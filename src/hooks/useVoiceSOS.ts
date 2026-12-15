import {useCallback, useEffect, useRef, useState} from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorEventLike) => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export type VoiceStatus =
  | 'unsupported'
  | 'idle'
  | 'listening'
  | 'permission_denied'
  | 'error';

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function useVoiceSOS(params: {
  triggerPhrase: string;
  onTriggerMatched: (transcript: string) => void;
}) {
  const {triggerPhrase, onTriggerMatched} = params;
  const isSupported = Boolean(getSpeechRecognitionCtor());

  const [status, setStatus] = useState<VoiceStatus>(isSupported ? 'idle' : 'unsupported');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastHeard, setLastHeard] = useState<string>('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const triggerPhraseRef = useRef(triggerPhrase);
  const onTriggerRef = useRef(onTriggerMatched);

  useEffect(() => {
    triggerPhraseRef.current = triggerPhrase;
  }, [triggerPhrase]);

  useEffect(() => {
    onTriggerRef.current = onTriggerMatched;
  }, [onTriggerMatched]);

  const stopListening = useCallback(() => {
    shouldKeepListeningRef.current = false;
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop errors if already stopped
      }
      recognitionRef.current = null;
    }
    setStatus(isSupported ? 'idle' : 'unsupported');
  }, [isSupported]);

  const startListening = useCallback(async () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      setErrorMessage(
        'Voice recognition is not supported in this browser. Use the manual SOS button below at any time.'
      );
      return;
    }

    setErrorMessage(null);

    // Explicitly request microphone access first so permission errors are crystal clear
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio: true});
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        setStatus('permission_denied');
        setErrorMessage(
          'Microphone access was blocked. Allow microphone permission in your browser settings or use manual SOS.'
        );
        return;
      }
    }

    stopListening();
    shouldKeepListeningRef.current = true;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || 'en-US';

    recognition.onstart = () => {
      setStatus('listening');
      setErrorMessage(null);
    };

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        combined += event.results[i][0]?.transcript || '';
      }
      const cleaned = combined.trim();
      if (!cleaned) return;
      setLastHeard(cleaned);

      const normalizedTarget = triggerPhraseRef.current.trim().toLowerCase();
      if (normalizedTarget.length >= 3 && cleaned.toLowerCase().includes(normalizedTarget)) {
        shouldKeepListeningRef.current = false;
        try {
          recognition.stop();
        } catch {
          // ignore
        }
        setStatus('idle');
        onTriggerRef.current(cleaned);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldKeepListeningRef.current = false;
        setStatus('permission_denied');
        setErrorMessage(
          'Microphone permission was denied. Enable microphone access or use manual SOS.'
        );
      } else if (event.error === 'audio-capture') {
        shouldKeepListeningRef.current = false;
        setStatus('error');
        setErrorMessage('No working microphone was detected on this device.');
      } else if (event.error === 'network') {
        shouldKeepListeningRef.current = false;
        setStatus('error');
        setErrorMessage(
          'Browser speech recognition requires a network connection on this device. Manual SOS still works offline.'
        );
      } else if (event.error === 'no-speech') {
        // Benign pause in speech; allow restart in onend
        setErrorMessage(null);
      } else if (event.error !== 'aborted') {
        setStatus('error');
        setErrorMessage(`Voice recognition paused (${event.error}). Manual SOS remains ready.`);
      }
    };

    recognition.onend = () => {
      if (shouldKeepListeningRef.current) {
        try {
          recognition.start();
        } catch {
          shouldKeepListeningRef.current = false;
          setStatus('idle');
        }
      } else {
        setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      shouldKeepListeningRef.current = false;
      setStatus('error');
      setErrorMessage('Could not start voice recognition. Use manual SOS instead.');
    }
  }, [stopListening]);

  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return {
    isSupported,
    status,
    errorMessage,
    lastHeard,
    startListening,
    stopListening,
  };
}
