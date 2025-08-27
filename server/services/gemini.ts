import axios from "axios";
import { config } from "../config";

// Interface para o cliente GLM-4 principal
class GLM4Client {
  private apiKey: string;
  private endpoint: string;
  private model: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || config.GLM4_API_KEY;
    this.endpoint = config.ai.endpoint;
    this.model = config.ai.model;
  }

  async sendMessage(
    message: string,
    history: Array<{role: string; content: string}> = [],
    options: {
      temperature?: number;
      max_tokens?: number;
      web_search?: boolean;
      useTranslationSettings?: boolean;
    } = {}
  ): Promise<string> {
    try {
      const messages = [
        {
          role: "system",
          content: options.useTranslationSettings 
            ? "Você é um tradutor profissional especializado. Traduza o texto de forma precisa e natural, mantendo o contexto e o tom original. Responda APENAS com a tradução, sem explicações, comentários ou formatação adicional."
            : "Você é um assistente AI útil e prestativo especializado em análise de texto e transcrições. Responda de forma clara, precisa e concisa."
        },
        ...history,
        {
          role: "user",
          content: message
        }
      ];

      const requestBody: any = {
        model: options.useTranslationSettings ? "glm-4-flash" : this.model,
        messages: messages,
        temperature: options.useTranslationSettings 
          ? config.ai.translationTemperature 
          : (options.temperature || config.ai.temperature),
        max_tokens: options.useTranslationSettings 
          ? config.ai.translationMaxTokens 
          : (options.max_tokens || config.ai.maxTokens)
      };

      // GLM-4 Flash uses simplified parameters
      if (this.model === 'glm-4-flash') {
        // GLM-4 Flash não precisa de parâmetros extras como o GLM-4.5
        requestBody.stream = false;
      }

      const response = await axios.post(
        this.endpoint,
        requestBody,
        {
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          },
          timeout: 30000
        }
      );

      return response.data.choices[0].message.content;
    } catch (error: any) {
      console.error('Erro na API GLM-4:', {
        message: error.message,
        status: error.response?.status,
        data: error.response?.data,
        apiKey: this.apiKey.substring(0, 10) + "..."
      });
      throw error;
    }
  }
}

// Clientes GLM-4
const glmClient = new GLM4Client();
const glmTranslationClient = new GLM4Client(config.GLM4_TRANSLATION_API_KEY);

// Função de fallback para tradução básica
function basicTranslation(text: string, targetLanguage: string): {
  translatedText: string;
  confidence: number;
  detectedLanguage: string;
} {
  console.log('🔄 Usando tradução básica de fallback');

  // Dicionário básico de traduções
  const basicDict: Record<string, Record<string, string>> = {
    "pt-BR": {
      "hello": "olá",
      "good": "bom",
      "bad": "ruim",
      "yes": "sim",
      "no": "não",
      "thank you": "obrigado",
      "please": "por favor"
    },
    "en-US": {
      "olá": "hello",
      "bom": "good", 
      "ruim": "bad",
      "sim": "yes",
      "não": "no",
      "obrigado": "thank you",
      "por favor": "please"
    },
    "es-ES": {
      "olá": "hola",
      "bom": "bueno",
      "ruim": "malo", 
      "sim": "sí",
      "não": "no",
      "obrigado": "gracias",
      "por favor": "por favor"
    }
  };

  let translatedText = text;
  const dictionary = basicDict[targetLanguage];

  if (dictionary) {
    Object.entries(dictionary).forEach(([original, translation]) => {
      const regex = new RegExp(`\\b${original}\\b`, 'gi');
      translatedText = translatedText.replace(regex, translation);
    });
  }

  return {
    translatedText: translatedText === text ? `[Tradução básica] ${text}` : translatedText,
    confidence: 0.3,
    detectedLanguage: "Auto-detectado"
  };
}

export interface AnalysisResult {
  answer: string;
  confidence: number;
  relatedTopics: string[];
}

export async function analyzeTranscriptionContent(
  transcription: string,
  question: string
): Promise<AnalysisResult> {
  try {
    const prompt = `Analise esta transcrição e responda à pergunta de forma direta e natural, sem usar formato JSON.

Transcrição: "${transcription}"
Pergunta: "${question}"

Responda de forma clara e direta, como em uma conversa normal. Não use formatação JSON.`;

    const response = await glmClient.sendMessage(prompt, [], {
      temperature: 0.3
    });

    // Retorna a resposta direta do modelo sem tentar parsear JSON
    return {
      answer: response || "Não foi possível gerar uma resposta baseada no conteúdo transcrito.",
      confidence: 0.8, // Confiança padrão alta para respostas diretas
      relatedTopics: ["análise", "transcrição"]
    };
  } catch (error) {
    console.error('Falha ao analisar conteúdo:', error);
    return {
      answer: "Ocorreu um erro ao processar sua solicitação. Por favor, tente novamente mais tarde.",
      confidence: 0,
      relatedTopics: []
    };
  }
}

export async function generateSummary(transcription: string): Promise<string> {
  try {
    const prompt = `Por favor, crie um resumo conciso do seguinte texto transcrito:

${transcription}

Mantenha os pontos principais e seja objetivo.`;

    const response = await glmClient.sendMessage(prompt);
    return response || "Não foi possível gerar um resumo.";
  } catch (error) {
    console.error('Falha ao gerar resumo:', error);
    return "Ocorreu um erro ao gerar o resumo. Por favor, tente novamente mais tarde.";
  }
}

export async function detectLanguageFromText(text: string): Promise<{
  language: string;
  confidence: number;
  languageCode: string;
}> {
  try {
    const prompt = `Detecte o idioma do seguinte texto e responda em JSON:

Texto: "${text}"

Formato de resposta:
{
  "language": "nome do idioma em português",
  "confidence": número entre 0 e 1,
  "languageCode": "código ISO como pt-BR, en-US, es-ES"
}`;

    const response = await glmClient.sendMessage(prompt);

    try {
      const data = JSON.parse(response);
      return {
        language: data.language || "Não identificado",
        confidence: Math.max(0, Math.min(1, data.confidence || 0.5)),
        languageCode: data.languageCode || "unknown"
      };
    } catch {
      // Fallback para detecção básica
      const portuguesePattern = /\b(é|são|não|com|para|uma|dos|das|pelo|pela)\b/i;
      const englishPattern = /\b(the|and|is|are|not|with|for|from|this|that)\b/i;
      const spanishPattern = /\b(es|son|no|con|para|una|del|por|este|esta)\b/i;

      if (portuguesePattern.test(text)) {
        return { language: "Português", confidence: 0.85, languageCode: "pt-BR" };
      } else if (englishPattern.test(text)) {
        return { language: "Inglês", confidence: 0.85, languageCode: "en-US" };
      } else if (spanishPattern.test(text)) {
        return { language: "Espanhol", confidence: 0.85, languageCode: "es-ES" };
      }

      return { language: "Português", confidence: 0.6, languageCode: "pt-BR" };
    }
  } catch (error) {
    console.error('Language detection error:', error);
    return {
      language: "Erro na detecção",
      confidence: 0,
      languageCode: "unknown"
    };
  }
}

export async function enhanceTranscriptionText(
  text: string,
  targetLanguage: string = "pt-BR"
): Promise<{
  enhancedText: string;
  corrections: string[];
  confidence: number;
}> {
  try {
    const languageNames: Record<string, string> = {
      "pt-BR": "português brasileiro",
      "en-US": "inglês americano", 
      "es-ES": "espanhol"
    };

    const targetLangName = languageNames[targetLanguage] || "português brasileiro";

    const prompt = `Aprimore este texto transcrito corrigindo gramática, ortografia e adicionando pontuação adequada. Responda em ${targetLangName}.

Texto: "${text}"

Responda em JSON:
{
  "enhancedText": "texto corrigido",
  "corrections": ["lista de correções feitas"],
  "confidence": número entre 0 e 1
}`;

    const response = await glmClient.sendMessage(prompt);

    try {
      const data = JSON.parse(response);
      return {
        enhancedText: data.enhancedText || text,
        corrections: Array.isArray(data.corrections) ? data.corrections : [],
        confidence: Math.max(0, Math.min(1, data.confidence || 0.8))
      };
    } catch {
      // Fallback básico
      const enhancedText = text
        .replace(/\s+/g, ' ')
        .replace(/\s+([.,!?])/g, '$1')
        .trim();

      return {
        enhancedText,
        corrections: ["Espaçamento normalizado"],
        confidence: 0.6
      };
    }
  } catch (error) {
    console.error('Enhancement error:', error);
    return {
      enhancedText: text,
      corrections: [],
      confidence: 0.5
    };
  }
}

export async function translateText(
  text: string,
  targetLanguage: string = "pt-BR",
  isAutoTranslation: boolean = false
): Promise<{
  translatedText: string;
  confidence: number;
  detectedLanguage: string;
}> {
  try {
    const languageNames: Record<string, string> = {
      "pt-BR": "português brasileiro",
      "en-US": "inglês americano", 
      "es-ES": "espanhol"
    };

    const targetLangName = languageNames[targetLanguage] || "português brasileiro";

    // Prompt otimizado para tradução
    const prompt = isAutoTranslation 
      ? `Traduza para ${targetLangName}: "${text}"`
      : `Traduza o seguinte texto para ${targetLangName} e detecte o idioma original.

Texto: "${text}"

Responda em JSON:
{
  "translatedText": "texto traduzido",
  "confidence": número entre 0 e 1,
  "detectedLanguage": "idioma detectado"
}`;

    // Para tradução automática, usar o cliente de tradução dedicado
    const clientToUse = isAutoTranslation ? glmTranslationClient : glmClient;

    console.log(`🔄 Tentando tradução com ${isAutoTranslation ? 'API de tradução' : 'API principal'}`);

    try {
      const response = await clientToUse.sendMessage(prompt, [], {
        useTranslationSettings: isAutoTranslation,
        temperature: isAutoTranslation ? 0.1 : 0.3
      });

      if (isAutoTranslation) {
        // Para tradução automática, resposta direta
        return {
          translatedText: response.trim(),
          confidence: 0.9,
          detectedLanguage: "Auto-detectado"
        };
      } else {
        // Para tradução manual, tentar parsear JSON
        try {
          const data = JSON.parse(response);
          return {
            translatedText: data.translatedText || response,
            confidence: Math.max(0, Math.min(1, data.confidence || 0.8)),
            detectedLanguage: data.detectedLanguage || "Auto-detectado"
          };
        } catch {
          return {
            translatedText: response,
            confidence: 0.7,
            detectedLanguage: "Auto-detectado"
          };
        }
      }
    } catch (primaryError: any) {
      console.error('Erro na API primária:', {
        status: primaryError.response?.status,
        data: primaryError.response?.data,
        message: primaryError.message
      });

      // Verificar se é erro de saldo insuficiente (429)
      if (primaryError.response?.status === 429) {
        console.log('💰 Saldo insuficiente na API primária, tentando API secundária...');
      }

      // Se for tradução automática e falhar, tentar com a API principal
      if (isAutoTranslation) {
        console.log('🔄 Tentando com API principal como fallback...');
        try {
          const fallbackResponse = await glmClient.sendMessage(
            `Traduza para ${targetLangName}: "${text}"`,
            [],
            { temperature: 0.1 }
          );

          return {
            translatedText: fallbackResponse.trim(),
            confidence: 0.8,
            detectedLanguage: "Fallback API"
          };
        } catch (fallbackError: any) {
          console.error('Fallback também falhou:', {
            status: fallbackError.response?.status,
            data: fallbackError.response?.data
          });
          // Usar tradução básica
          return basicTranslation(text, targetLanguage);
        }
      } else {
        // Para tradução manual, tentar com cliente de tradução
        try {
          console.log('🔄 Tentando API de tradução como fallback...');
          const response = await glmTranslationClient.sendMessage(prompt, [], {
            useTranslationSettings: true
          });

          return {
            translatedText: response,
            confidence: 0.7,
            detectedLanguage: "API secundária"
          };
        } catch (secondaryError: any) {
          console.error('API secundária também falhou:', {
            status: secondaryError.response?.status,
            data: secondaryError.response?.data
          });
          // Usar tradução básica
          return basicTranslation(text, targetLanguage);
        }
      }
    }
  } catch (error: any) {
    console.error('Translation error completo:', error);
    return basicTranslation(text, targetLanguage);
  }
}

export async function analyzeSentiment(text: string): Promise<{
  rating: number;
  confidence: number;
  sentiment: string;
}> {
  try {
    const prompt = `Analise o sentimento do seguinte texto e forneça uma avaliação.

Texto: "${text}"

Responda em JSON:
{
  "rating": número de 1 a 5 (1=muito negativo, 5=muito positivo),
  "confidence": número entre 0 e 1,
  "sentiment": "positivo", "negativo" ou "neutro"
}`;

    const response = await glmClient.sendMessage(prompt);

    try {
      const data = JSON.parse(response);
      return {
        rating: Math.max(1, Math.min(5, Math.round(data.rating || 3))),
        confidence: Math.max(0, Math.min(1, data.confidence || 0.5)),
        sentiment: data.sentiment || "neutro"
      };
    } catch {
      // Análise básica de sentimento por palavras-chave
      const positiveWords = /\b(bom|ótimo|excelente|feliz|amor|sucesso|parabéns)\b/gi;
      const negativeWords = /\b(ruim|péssimo|triste|ódio|problema|erro|falha)\b/gi;

      const positiveMatches = (text.match(positiveWords) || []).length;
      const negativeMatches = (text.match(negativeWords) || []).length;

      let rating = 3;
      let sentiment = "neutro";

      if (positiveMatches > negativeMatches) {
        rating = Math.min(5, 3 + positiveMatches);
        sentiment = "positivo";
      } else if (negativeMatches > positiveMatches) {
        rating = Math.max(1, 3 - negativeMatches);
        sentiment = "negativo";
      }

      return {
        rating,
        confidence: 0.7,
        sentiment
      };
    }
  } catch (error) {
    console.error('Sentiment analysis error:', error);
    return {
      rating: 3,
      confidence: 0.5,
      sentiment: "neutro"
    };
  }
}