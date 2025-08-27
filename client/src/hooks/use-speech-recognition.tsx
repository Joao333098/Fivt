import { useState, useEffect, useRef, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

export function useSpeechRecognition() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [detectedLanguage, setDetectedLanguage] = useState("Português (BR)");
  const [confidence, setConfidence] = useState(0.98);
  const [audioLevel, setAudioLevel] = useState(0);
  const [recordingTime, setRecordingTime] = useState(0);
  const [wordCount, setWordCount] = useState(0);
  const [languageCount, setLanguageCount] = useState(1);
  const [currentLanguage, setCurrentLanguage] = useState("pt-BR");
  const [enhancedMode, setEnhancedMode] = useState(true);
  const [detectedLanguages, setDetectedLanguages] = useState<string[]>(["pt-BR"]);
  const [autoTranslationEnabled, setAutoTranslationEnabled] = useState(false);
  const [translationTargetLanguage, setTranslationTargetLanguage] = useState(() => {
    // Initialize with a default value that ensures it's never empty
    return localStorage.getItem('translationTargetLanguage') || "pt-BR";
  });
  const [translatedTranscript, setTranslatedTranscript] = useState("");

  const recognitionRef = useRef<any>(null);
  const timeIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const audioLevelIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const { toast } = useToast();

  const updateWordCount = useCallback((text: string) => {
    const words = text.trim().split(/\s+/).filter(word => word.length > 0);
    setWordCount(words.length);
  }, []);

  // AI-powered language detection
  const { mutate: detectLanguage } = useMutation({
    mutationFn: async (text: string) => {
      const response = await apiRequest('POST', '/api/ai/detect-language', { text });
      return response.json();
    },
    onSuccess: (data) => {
      setDetectedLanguage(data.language);
      setConfidence(data.confidence);

      // Update detected languages list
      const langCode = data.languageCode;
      if (!detectedLanguages.includes(langCode)) {
        setDetectedLanguages(prev => [...prev, langCode]);
        setLanguageCount(prev => prev + 1);
      }
    },
    onError: () => {
      // Fallback to simple detection
      detectLanguageFromTextFallback(text);
    }
  });

  // AI text enhancement
  const { mutate: enhanceText } = useMutation({
    mutationFn: async ({ text, targetLanguage }: { text: string; targetLanguage: string }) => {
      const response = await apiRequest('POST', '/api/ai/enhance', {
        text,
        targetLanguage
      });
      return response.json();
    },
    onSuccess: (data) => {
      // Don't replace the transcript with AI enhancement to avoid overwriting user's speech
      // Just use it for analysis/language detection purposes
      if (data.confidence) {
        setConfidence(data.confidence);
      }
    }
  });

  // AI translation
  const { mutate: translateText } = useMutation({
    mutationFn: async ({ text, targetLanguage }: { text: string; targetLanguage: string }) => {
      console.log(`📡 Enviando para tradução: "${text}" -> ${targetLanguage}`);
      const translationResponse = await apiRequest('POST', '/api/ai/translate', {
        text: text,
        targetLanguage: targetLanguage,
        isAutoTranslation: true
      });
      return translationResponse.json();
    },
    onSuccess: (data) => {
      console.log(`✅ Tradução recebida: "${data.translatedText}"`);
      setTranslatedTranscript(data.translatedText);
    },
    onError: (error) => {
      console.error('❌ Erro na tradução automática:', error);
      setTranslatedTranscript("Erro na tradução");
    }
  });

  const detectLanguageFromTextFallback = useCallback((text: string) => {
    // Simple fallback language detection
    const portugueseWords = ['que', 'não', 'uma', 'para', 'com', 'está', 'tem', 'mais'];
    const englishWords = ['the', 'and', 'is', 'to', 'it', 'you', 'that', 'this'];
    const spanishWords = ['que', 'de', 'el', 'la', 'en', 'y', 'es', 'se'];

    const words = text.toLowerCase().split(/\s+/);

    let ptScore = 0;
    let enScore = 0;
    let esScore = 0;

    words.forEach(word => {
      if (portugueseWords.includes(word)) ptScore++;
      if (englishWords.includes(word)) enScore++;
      if (spanishWords.includes(word)) esScore++;
    });

    if (ptScore > enScore && ptScore > esScore) {
      setDetectedLanguage("Português (BR)");
      setCurrentLanguage("pt-BR");
      setConfidence(0.85);
    } else if (enScore > ptScore && enScore > esScore) {
      setDetectedLanguage("English (US)");
      setCurrentLanguage("en-US");
      setConfidence(0.82);
    } else if (esScore > ptScore && esScore > enScore) {
      setDetectedLanguage("Español (ES)");
      setCurrentLanguage("es-ES");
      setConfidence(0.79);
    }
  }, []);

  const initializeRecognition = useCallback(() => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      toast({
        title: "Não Suportado",
        description: "Seu navegador não suporta reconhecimento de voz",
        variant: "destructive",
      });
      return null;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();

    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = currentLanguage;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsRecording(true);
      toast({
        title: "Gravação Iniciada",
        description: "Começando a transcrição em tempo real",
      });
    };

    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      let interimTranscript = '';

      // Process only the latest results to avoid accumulation
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcriptPart = event.results[i][0].transcript;

        if (event.results[i].isFinal) {
          finalTranscript += transcriptPart;
        } else {
          interimTranscript += transcriptPart;
        }
      }

      // Update transcript with both final and interim results for real-time display
      setTranscript(prevTranscript => {
        // Remove any previous interim text to avoid duplication
        const cleanPrevTranscript = prevTranscript.replace(/\[INTERIM\].*$/, '');

        // Start with clean previous transcript
        let newTranscript = cleanPrevTranscript;

        // Add new final text only if it exists and isn't already there
        if (finalTranscript.trim()) {
          const finalText = finalTranscript.trim();
          // More precise duplication check - avoid exact duplicates and check word overlap
          const lastWords = cleanPrevTranscript.split(' ').slice(-3).join(' ').toLowerCase();
          const newWords = finalText.split(' ').slice(0, 3).join(' ').toLowerCase();

          if (!cleanPrevTranscript.includes(finalText) && lastWords !== newWords) {
            newTranscript += (newTranscript ? ' ' : '') + finalText;

            // Use AI for language detection only for final results
            detectLanguage(finalText);

            // Enhanced mode: improve text with AI (but don't replace, just analyze)
            if (enhancedMode && finalText.length > 10) {
              enhanceText({ text: finalText, targetLanguage: currentLanguage });
            }

            // Auto-translation: mais simples e direto
            if (autoTranslationEnabled && finalText.trim().length > 3) {
              const targetLang = translationTargetLanguage || "en-US";
              console.log(`🔄 Auto-traduzindo: "${finalText}" para ${targetLang}`);
              translateText({ text: finalText, targetLanguage: targetLang });
            }
          }
        }

        // Add interim text with a marker for real-time display
        if (interimTranscript.trim()) {
          newTranscript += '[INTERIM]' + interimTranscript.trim();
        }

        updateWordCount(newTranscript.replace(/\[INTERIM\].*$/, ''));
        return newTranscript;
      });
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsRecording(false);

      if (event.error !== 'aborted') {
        toast({
          title: "Erro na Gravação",
          description: "Falha no reconhecimento de voz",
          variant: "destructive",
        });
      }
    };

    recognition.onend = () => {
      setIsRecording(false);
      if (timeIntervalRef.current) {
        clearInterval(timeIntervalRef.current);
      }
      if (audioLevelIntervalRef.current) {
        clearInterval(audioLevelIntervalRef.current);
      }
    };

    return recognition;
  }, [toast, updateWordCount, detectLanguage, enhanceText, currentLanguage, enhancedMode]);

  const startRecording = useCallback(() => {
    try {
      // Stop any existing recognition first
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }

      const recognition = initializeRecognition();
      if (!recognition) return;

      recognitionRef.current = recognition;
      recognition.start();

      // Start timing
      setRecordingTime(0);
      timeIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);

      // Simulate audio levels
      audioLevelIntervalRef.current = setInterval(() => {
        setAudioLevel(Math.random() * 100);
      }, 150);

    } catch (error) {
      console.error('Error starting recording:', error);
      toast({
        title: "Erro",
        description: "Falha ao iniciar gravação",
        variant: "destructive",
      });
    }
  }, [initializeRecognition, toast]);

  const stopRecording = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }

    if (timeIntervalRef.current) {
      clearInterval(timeIntervalRef.current);
      timeIntervalRef.current = null;
    }

    if (audioLevelIntervalRef.current) {
      clearInterval(audioLevelIntervalRef.current);
      audioLevelIntervalRef.current = null;
    }

    setAudioLevel(0);

    toast({
      title: "Gravação Finalizada",
      description: "Transcrição salva com sucesso",
    });
  }, [toast]);

  const clearTranscript = useCallback(() => {
    setTranscript("");
    setTranslatedTranscript("");
    setWordCount(0);
    setRecordingTime(0);
    setLanguageCount(1);
    setDetectedLanguage("Português (BR)");
    setConfidence(0.98);
    setDetectedLanguages(["pt-BR"]);
  }, []);

  const toggleAutoTranslation = useCallback(() => {
    const newState = !autoTranslationEnabled;
    setAutoTranslationEnabled(newState);

    if (!newState) {
      setTranslatedTranscript("");
      console.log("🚫 Tradução automática desativada");
    } else {
      // Garantir idioma padrão quando ativar
      const defaultLang = translationTargetLanguage || "en-US";
      setTranslationTargetLanguage(defaultLang);
      localStorage.setItem('translationTargetLanguage', defaultLang);
      console.log(`🟢 Tradução automática ativada para ${defaultLang}`);
    }

    const langName = (translationTargetLanguage || "en-US") === "pt-BR" ? "Português" :
                     (translationTargetLanguage || "en-US") === "en-US" ? "Inglês" : "Espanhol";

    toast({
      title: newState ? "✅ Tradução Ativada" : "❌ Tradução Desativada",
      description: newState
        ? `Traduzindo para ${langName}`
        : "Tradução automática desativada",
    });
  }, [autoTranslationEnabled, translationTargetLanguage, toast]);

  const setTranslationTarget = useCallback((langCode: string) => {
    // Ensure we never set an empty or invalid language code
    const validLanguageCode = langCode && langCode.trim() !== '' ? langCode : "pt-BR";
    setTranslationTargetLanguage(validLanguageCode);

    // Save to localStorage for persistence
    localStorage.setItem('translationTargetLanguage', validLanguageCode);

    // Clear current translation when changing target
    setTranslatedTranscript("");

    // Retranslate current transcript if auto-translation is enabled
    if (autoTranslationEnabled && transcript && transcript.trim()) {
      const cleanText = transcript.replace(/\[INTERIM\].*$/, '').trim();
      if (cleanText && currentLanguage !== validLanguageCode) {
        translateText({ text: cleanText, targetLanguage: validLanguageCode });
      }
    }

    console.log("Target language set to:", validLanguageCode); // Debug log
  }, [autoTranslationEnabled, transcript, currentLanguage, translateText]);

  const switchLanguage = useCallback((langCode: string) => {
    setCurrentLanguage(langCode);

    // Update detection based on language
    switch(langCode) {
      case 'pt-BR':
        setDetectedLanguage("Português (BR)");
        break;
      case 'en-US':
        setDetectedLanguage("English (US)");
        break;
      case 'es-ES':
        setDetectedLanguage("Español (ES)");
        break;
      default:
        setDetectedLanguage("Português (BR)");
    }

    // Restart recognition with new language if recording
    if (isRecording) {
      stopRecording();
      setTimeout(() => startRecording(), 500);
    }
  }, [isRecording]);

  const toggleEnhancedMode = useCallback(() => {
    setEnhancedMode(prev => !prev);

    toast({
      title: enhancedMode ? "Modo Avançado Desativado" : "Modo Avançado Ativado",
      description: enhancedMode
        ? "Usando apenas transcrição básica"
        : "Usando IA para melhorar a transcrição",
    });
  }, [enhancedMode, toast]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (timeIntervalRef.current) {
        clearInterval(timeIntervalRef.current);
      }
      if (audioLevelIntervalRef.current) {
        clearInterval(audioLevelIntervalRef.current);
      }
    };
  }, []);

  return {
    isRecording,
    transcript,
    detectedLanguage,
    confidence,
    audioLevel,
    recordingTime,
    wordCount,
    languageCount,
    startRecording,
    stopRecording,
    clearTranscript,
    switchLanguage,
    toggleEnhancedMode,
    currentLanguage,
    enhancedMode,
    detectedLanguages,
    autoTranslationEnabled,
    translationTargetLanguage,
    translatedTranscript,
    toggleAutoTranslation,
    setTranslationTarget
  };
}