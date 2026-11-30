import React, { useEffect, useRef, useState } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  RefreshCw,
  Maximize2,
  PictureInPicture2,
  Wifi,
} from 'lucide-react';
import { CallState } from '../hooks/useRealtime';
import { Language, formatCallDuration } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { AvatarImage } from './BrandLogo';

export function CallOverlay({
  callState,
  language,
  isMuted,
  isCameraOff,
  networkQuality,
  callError,
  localStream,
  remoteStream,
  onAccept,
  onDeclineOrEnd,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
}: {
  callState: CallState;
  language: Language;
  isMuted: boolean;
  isCameraOff: boolean;
  networkQuality: 'good' | 'fair';
  callError: string | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onAccept: () => void;
  onDeclineOrEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
}) {
  const t = getCopy(language);
  const [elapsedSec, setElapsedSec] = useState(0);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (callState.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - callState.startedAtMs) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, callState]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, callState]);

  if (callState.status === 'idle') return null;

  const isVideo = callState.type === 'video';

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={isVideo ? t.messages.videoCall : t.messages.voiceCall}
      className="fixed inset-0 z-[80] bg-neutral-950/95 backdrop-blur-lg flex flex-col justify-between p-6 text-white"
    >
      {/* Top Bar: Network Quality & Fullscreen / PiP */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-neutral-300">
          <Wifi className={`w-4 h-4 ${networkQuality === 'good' ? 'text-emerald-400' : 'text-amber-400'}`} />
          <span>{networkQuality === 'good' ? t.messages.networkGood : t.messages.networkFair}</span>
        </div>

        {isVideo && callState.status === 'connected' && (
          <div className="flex items-center gap-2">
            {document.pictureInPictureEnabled && (
              <button
                type="button"
                onClick={() => remoteVideoRef.current?.requestPictureInPicture?.().catch(() => {})}
                aria-label={t.messages.pip}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => overlayRef.current?.requestFullscreen?.().catch(() => {})}
              aria-label={t.shorts.fullscreen}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Center Stage */}
      <div className="relative flex-1 flex flex-col items-center justify-center my-4 overflow-hidden rounded-3xl">
        {isVideo && callState.status === 'connected' ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover rounded-3xl bg-neutral-900"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 w-28 sm:w-36 aspect-[9/16] object-cover rounded-2xl border-2 border-white/30 bg-black shadow-2xl"
            />
            <div className="absolute top-4 left-4 px-3 py-1.5 rounded-xl bg-black/50 backdrop-blur-md text-xs">
              <span className="font-semibold">{callState.peer.name}</span> ·{' '}
              <span className="tabular-nums font-mono">{formatCallDuration(elapsedSec)}</span>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center text-center space-y-4">
            <AvatarImage
              src={callState.peer.logoUrl}
              name={callState.peer.name}
              sizeClass="w-28 h-28"
            />
            <div>
              <h2 className="font-display text-2xl font-bold">{callState.peer.name}</h2>
              <p className="text-sm font-mono text-neutral-400">{callState.peer.handle}</p>
            </div>
            <p className="text-sm text-neutral-300 tabular-nums">
              {callState.status === 'incoming'
                ? `${t.messages.incomingCall} (${isVideo ? t.messages.videoCall : t.messages.voiceCall})`
                : callState.status === 'outgoing'
                  ? t.messages.ringing
                  : formatCallDuration(elapsedSec)}
            </p>
            {callError && (
              <p className="text-xs text-rose-400 max-w-xs">{callError}</p>
            )}
          </div>
        )}
        <audio ref={remoteAudioRef} autoPlay className="hidden" />
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-center gap-4 pb-4">
        {callState.status === 'incoming' ? (
          <>
            <button
              type="button"
              onClick={onDeclineOrEnd}
              aria-label={t.messages.decline}
              className="px-6 py-3.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm inline-flex items-center gap-2"
            >
              <PhoneOff className="w-5 h-5" />
              <span>{t.messages.decline}</span>
            </button>
            <button
              type="button"
              onClick={onAccept}
              aria-label={t.messages.accept}
              className="px-6 py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm inline-flex items-center gap-2"
            >
              <Phone className="w-5 h-5" />
              <span>{t.messages.accept}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? t.messages.unmuteMic : t.messages.muteMic}
              className={`p-4 rounded-full transition-colors ${
                isMuted ? 'bg-white text-neutral-950' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {isVideo && (
              <>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  aria-label={isCameraOff ? t.messages.camOn : t.messages.camOff}
                  className={`p-4 rounded-full transition-colors ${
                    isCameraOff ? 'bg-white text-neutral-950' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={onSwitchCamera}
                  aria-label={t.messages.switchCam}
                  className="p-4 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onDeclineOrEnd}
              aria-label={t.messages.endCall}
              className="p-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white transition-colors"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
