import { useEffect, useRef, useState, useCallback } from 'react';
import { ChannelProfile } from '../types/bashartube';
import { createCallRecord, updateCallStatus } from '../services/dbService';

export type CallState =
  | { status: 'idle' }
  | {
      status: 'outgoing';
      callId: string;
      type: 'voice' | 'video';
      peer: { uid: string; name: string; handle: string; logoUrl: string };
    }
  | {
      status: 'incoming';
      callId: string;
      type: 'voice' | 'video';
      peer: { uid: string; name: string; handle: string; logoUrl: string };
    }
  | {
      status: 'connected';
      callId: string;
      type: 'voice' | 'video';
      peer: { uid: string; name: string; handle: string; logoUrl: string };
      startedAtMs: number;
    };

export function useRealtimeAndCalls(params: {
  uid?: string;
  channel: ChannelProfile | null;
  getIdToken: () => Promise<string | null>;
  onIncomingNotification?: (title: string) => void;
}) {
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [typingByUid, setTypingByUid] = useState<Record<string, number>>({});
  const [callState, setCallState] = useState<CallState>({ status: 'idle' });
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [networkQuality, setNetworkQuality] = useState<'good' | 'fair'>('good');
  const [callError, setCallError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callStateRef = useRef<CallState>({ status: 'idle' });
  const ringTimeoutRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  const sendWs = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const cleanupCallResources = useCallback(() => {
    if (ringTimeoutRef.current) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setIsMuted(false);
    setIsCameraOff(false);
  }, []);

  const createPeerConnection = useCallback(
    async (peerUid: string, callId: string) => {
      let iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
      try {
        const res = await fetch('/api/webrtc/config');
        if (res.ok) {
          const cfg = await res.json();
          if (Array.isArray(cfg.iceServers)) iceServers = cfg.iceServers;
        }
      } catch {
        // Fallback STUN
      }

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      const remote = new MediaStream();
      setRemoteStream(remote);

      pc.ontrack = (ev) => {
        ev.streams[0]?.getTracks().forEach((t) => remote.addTrack(t));
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({
            type: 'call:ice-candidate',
            toUid: peerUid,
            callId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === 'disconnected' || st === 'failed') {
          setNetworkQuality('fair');
        } else if (st === 'connected' || st === 'completed') {
          setNetworkQuality('good');
        }
      };

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      return pc;
    },
    [sendWs]
  );

  // Connect WebSocket when user is authenticated
  useEffect(() => {
    if (!params.uid) {
      setWsConnected(false);
      return;
    }

    let closedByUser = false;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      const token = await params.getIdToken();
      if (!token || closedByUser) return;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = async (event) => {
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'auth:ok') {
          setWsConnected(true);
          if (Array.isArray(msg.onlineUids)) {
            setOnlineUids(new Set(msg.onlineUids));
          }
          return;
        }

        if (msg.type === 'presence:update') {
          setOnlineUids((prev) => {
            const next = new Set(prev);
            if (msg.online) next.add(msg.uid);
            else next.delete(msg.uid);
            return next;
          });
          return;
        }

        if (msg.type === 'chat:typing') {
          setTypingByUid((prev) => ({
            ...prev,
            [msg.fromUid]: msg.isTyping ? Date.now() : 0,
          }));
          return;
        }

        if (msg.type === 'notify:push' && params.onIncomingNotification) {
          params.onIncomingNotification(msg.title || 'New notification');
          return;
        }

        if (msg.type === 'call:ring') {
          if (callStateRef.current.status !== 'idle') {
            sendWs({ type: 'call:decline', toUid: msg.fromUid, callId: msg.callId });
            return;
          }
          setCallError(null);
          setCallState({
            status: 'incoming',
            callId: msg.callId,
            type: msg.callType === 'video' ? 'video' : 'voice',
            peer: {
              uid: msg.fromUid,
              name: msg.callerName || 'Caller',
              handle: msg.callerHandle || '@user',
              logoUrl: msg.callerLogo || '',
            },
          });
          return;
        }

        if (msg.type === 'call:accept') {
          const cur = callStateRef.current;
          if (cur.status === 'outgoing' && cur.callId === msg.callId) {
            if (ringTimeoutRef.current) {
              window.clearTimeout(ringTimeoutRef.current);
              ringTimeoutRef.current = null;
            }
            const pc = await createPeerConnection(cur.peer.uid, cur.callId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'call:offer',
              toUid: cur.peer.uid,
              callId: cur.callId,
              sdp: offer,
            });
            setCallState({
              status: 'connected',
              callId: cur.callId,
              type: cur.type,
              peer: cur.peer,
              startedAtMs: Date.now(),
            });
            updateCallStatus(cur.callId, 'active', 0).catch(() => {});
          }
          return;
        }

        if (msg.type === 'call:offer') {
          const cur = callStateRef.current;
          if (cur.status === 'connected' && cur.callId === msg.callId && pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            for (const cand of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingIceRef.current = [];
            const answer = await pcRef.current.createAnswer();
            await pcRef.current.setLocalDescription(answer);
            sendWs({
              type: 'call:answer',
              toUid: cur.peer.uid,
              callId: cur.callId,
              sdp: answer,
            });
          }
          return;
        }

        if (msg.type === 'call:answer') {
          const cur = callStateRef.current;
          if (cur.status === 'connected' && cur.callId === msg.callId && pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            for (const cand of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingIceRef.current = [];
          }
          return;
        }

        if (msg.type === 'call:ice-candidate' && msg.candidate) {
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(msg.candidate);
          }
          return;
        }

        if (msg.type === 'call:decline' || msg.type === 'call:end') {
          const cur = callStateRef.current;
          if (cur.status !== 'idle' && cur.callId === msg.callId) {
            cleanupCallResources();
            setCallState({ status: 'idle' });
          }
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [params.uid, params.getIdToken, createPeerConnection, cleanupCallResources, sendWs]);

  const startCall = useCallback(
    async (callee: ChannelProfile, type: 'voice' | 'video') => {
      if (!params.channel) return;
      setCallError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === 'video' ? { facingMode: 'user' } : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
      } catch {
        setCallError('Microphone/Camera permission denied or unavailable.');
        return;
      }

      const callId = `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      await createCallRecord({
        id: callId,
        callerChannel: params.channel,
        calleeChannel: callee,
        type,
      });

      setCallState({
        status: 'outgoing',
        callId,
        type,
        peer: {
          uid: callee.ownerUid,
          name: callee.name,
          handle: callee.handle,
          logoUrl: callee.logoUrl,
        },
      });

      sendWs({
        type: 'call:ring',
        toUid: callee.ownerUid,
        callId,
        callType: type,
        callerName: params.channel.name,
        callerHandle: params.channel.handle,
        callerLogo: params.channel.logoUrl,
      });

      // Missed call after 35 seconds unanswered
      ringTimeoutRef.current = window.setTimeout(() => {
        const cur = callStateRef.current;
        if (cur.status === 'outgoing' && cur.callId === callId) {
          sendWs({ type: 'call:end', toUid: callee.ownerUid, callId });
          updateCallStatus(callId, 'missed', 0).catch(() => {});
          cleanupCallResources();
          setCallState({ status: 'idle' });
        }
      }, 35_000);
    },
    [params.channel, sendWs, cleanupCallResources]
  );

  const acceptIncomingCall = useCallback(async () => {
    const cur = callStateRef.current;
    if (cur.status !== 'incoming') return;
    setCallError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: cur.type === 'video' ? { facingMode: 'user' } : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
    } catch {
      setCallError('Microphone/Camera permission is required to answer.');
      return;
    }

    await createPeerConnection(cur.peer.uid, cur.callId);
    setCallState({
      status: 'connected',
      callId: cur.callId,
      type: cur.type,
      peer: cur.peer,
      startedAtMs: Date.now(),
    });
    sendWs({
      type: 'call:accept',
      toUid: cur.peer.uid,
      callId: cur.callId,
    });
  }, [createPeerConnection, sendWs]);

  const declineOrEndCall = useCallback(async () => {
    const cur = callStateRef.current;
    if (cur.status === 'idle') return;

    if (cur.status === 'incoming') {
      sendWs({ type: 'call:decline', toUid: cur.peer.uid, callId: cur.callId });
      await updateCallStatus(cur.callId, 'declined', 0).catch(() => {});
    } else if (cur.status === 'outgoing') {
      sendWs({ type: 'call:end', toUid: cur.peer.uid, callId: cur.callId });
      await updateCallStatus(cur.callId, 'missed', 0).catch(() => {});
    } else if (cur.status === 'connected') {
      const durationSec = Math.max(1, Math.round((Date.now() - cur.startedAtMs) / 1000));
      sendWs({ type: 'call:end', toUid: cur.peer.uid, callId: cur.callId });
      await updateCallStatus(cur.callId, 'ended', durationSec).catch(() => {});
    }

    cleanupCallResources();
    setCallState({ status: 'idle' });
  }, [sendWs, cleanupCallResources]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsMuted(next);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isCameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsCameraOff(next);
  }, [isCameraOff]);

  const switchCamera = useCallback(async () => {
    if (!localStreamRef.current || !pcRef.current) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newVideoTrack) {
        await sender.replaceTrack(newVideoTrack);
      }
      if (oldVideoTrack) {
        oldVideoTrack.stop();
        localStreamRef.current.removeTrack(oldVideoTrack);
      }
      if (newVideoTrack) {
        localStreamRef.current.addTrack(newVideoTrack);
      }
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setFacingMode(nextMode);
    } catch {
      setCallError('Unable to switch camera on this device.');
    }
  }, [facingMode]);

  const emitTyping = useCallback(
    (toUid: string, isTyping: boolean) => {
      sendWs({ type: 'chat:typing', toUid, isTyping });
    },
    [sendWs]
  );

  return {
    wsConnected,
    onlineUids,
    typingByUid,
    callState,
    isMuted,
    isCameraOff,
    networkQuality,
    callError,
    localStream,
    remoteStream,
    startCall,
    acceptIncomingCall,
    declineOrEndCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    emitTyping,
  };
}
