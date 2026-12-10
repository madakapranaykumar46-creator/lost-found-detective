import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR =
  process.env.NODE_ENV === 'production'
    ? path.resolve('/tmp', 'lfd-uploads')
    : path.resolve(process.cwd(), 'uploads');

const devAssetsImagesDir = path.resolve(process.cwd(), 'src/assets/images');
const prodAssetsImagesDir = path.resolve(process.cwd(), 'dist/src/assets/images');
const ASSETS_IMAGES_DIR = fs.existsSync(devAssetsImagesDir)
  ? devAssetsImagesDir
  : prodAssetsImagesDir;

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function safeResolveImageFile(imageUrl: string): { mimeType: string; data: string } | null {
  if (!imageUrl || typeof imageUrl !== 'string') return null;

  let baseDir: string | null = null;
  let relativeName = '';

  if (imageUrl.startsWith('/api/media/')) {
    baseDir = UPLOADS_DIR;
    relativeName = imageUrl.slice('/api/media/'.length);
  } else if (imageUrl.startsWith('/src/assets/images/')) {
    baseDir = ASSETS_IMAGES_DIR;
    relativeName = imageUrl.slice('/src/assets/images/'.length);
  } else {
    return null;
  }

  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(relativeName)) {
    return null;
  }

  const resolvedPath = path.resolve(baseDir, relativeName);
  if (!resolvedPath.startsWith(baseDir + path.sep)) {
    return null;
  }

  if (!fs.existsSync(resolvedPath)) {
    return null;
  }

  const ext = path.extname(relativeName).slice(1).toLowerCase();
  const mimeType = EXT_TO_MIME[ext];
  if (!mimeType) return null;

  const buffer = fs.readFileSync(resolvedPath);
  return {
    mimeType,
    data: buffer.toString('base64'),
  };
}

function extractInlineImageFromPayload(
  imageBase64?: unknown,
  imageMimeType?: unknown,
  imageUrl?: unknown
): { mimeType: string; data: string } | null {
  if (typeof imageBase64 === 'string' && imageBase64.length > 0) {
    let rawBase64 = imageBase64;
    let detectedMime = typeof imageMimeType === 'string' ? imageMimeType : 'image/jpeg';

    const dataUrlMatch = imageBase64.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/);
    if (dataUrlMatch) {
      detectedMime = dataUrlMatch[1];
      rawBase64 = dataUrlMatch[2];
    }

    if (!MIME_TO_EXT[detectedMime]) {
      throw new Error('Unsupported image format. Use JPEG, PNG, or WebP.');
    }
    const byteLength = Buffer.byteLength(rawBase64, 'base64');
    if (byteLength > 4 * 1024 * 1024) {
      throw new Error('Image exceeds the 4 MB maximum upload limit.');
    }
    return { mimeType: detectedMime === 'image/jpg' ? 'image/jpeg' : detectedMime, data: rawBase64 };
  }

  if (typeof imageUrl === 'string' && imageUrl.length > 0) {
    return safeResolveImageFile(imageUrl);
  }

  return null;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 503, message: rawMessage };
  }
  if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  return { status: 500, message: rawMessage || 'AI service request failed.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'lost-and-found-detective' });
  });

  // Upload image safely to server disk (avoids storing base64 blobs in Firestore)
  app.post('/api/media/upload', (req: Request, res: Response) => {
    try {
      const { dataUrl } = req.body ?? {};
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'A valid image data URL (JPEG, PNG, or WebP) is required.' });
        return;
      }

      const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are supported.' });
        return;
      }

      const mimeType = match[1];
      const base64Data = match[2];
      const ext = MIME_TO_EXT[mimeType];
      const buffer = Buffer.from(base64Data, 'base64');

      if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
        res.status(400).json({ error: 'Image file must be between 1 byte and 4 MB.' });
        return;
      }

      const fileId = crypto.randomUUID().replace(/-/g, '');
      const filename = `${fileId}.${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);

      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.json({ imageUrl: `/api/media/${filename}` });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to store uploaded photograph.',
      });
    }
  });

  // Serve uploaded media safely
  app.get('/api/media/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, filename);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    if (!fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }

    const ext = path.extname(filename).slice(1).toLowerCase();
    res.setHeader('Content-Type', EXT_TO_MIME[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolvedPath);
  });

  // Agent 1: Image Analysis Agent
  app.post('/api/ai/analyze-item', async (req: Request, res: Response) => {
    try {
      const { title, description, category, imageBase64, imageMimeType, imageUrl } = req.body ?? {};
      const titleStr = typeof title === 'string' ? title.trim().slice(0, 120) : '';
      const descStr = typeof description === 'string' ? description.trim().slice(0, 1500) : '';
      const catStr = typeof category === 'string' ? category.trim().slice(0, 60) : '';

      const inlineImage = extractInlineImageFromPayload(imageBase64, imageMimeType, imageUrl);
      if (!inlineImage && descStr.length < 5 && titleStr.length < 2) {
        res.status(400).json({
          error: 'Provide an item photograph or a brief title and description to analyze.',
        });
        return;
      }

      const ai = getGeminiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (inlineImage) {
        parts.push({ inlineData: inlineImage });
      }

      parts.push({
        text: [
          'Analyze this lost or found personal item for Lost & Found Detective.',
          titleStr ? `Reported title: ${titleStr}` : '',
          catStr ? `Reported category: ${catStr}` : '',
          descStr ? `User description: ${descStr}` : '',
          'Extract objective, verifiable visual and descriptive attributes. Propose 2 to 3 private ownership verification questions that a real owner could answer without giving away the answer publicly.',
        ]
          .filter(Boolean)
          .join('\n'),
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are the Image Analysis Agent for Lost & Found Detective. Identify object category, colors, visible logos/text, wear condition, and distinctive markings accurately. Never invent details not visible in the image or text.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              primaryColor: { type: Type.STRING },
              secondaryColors: { type: Type.ARRAY, items: { type: Type.STRING } },
              brandOrText: { type: Type.STRING },
              condition: { type: Type.STRING },
              distinctiveFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedTitle: { type: Type.STRING },
              suggestedVerificationQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
              summary: { type: Type.STRING },
            },
            required: [
              'category',
              'primaryColor',
              'secondaryColors',
              'brandOrText',
              'condition',
              'distinctiveFeatures',
              'suggestedTitle',
              'suggestedVerificationQuestions',
              'summary',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ analysis: parsed });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Agent 2: Smart Matching Agent
  app.post('/api/ai/match-items', async (req: Request, res: Response) => {
    try {
      const { sourceItem, candidates } = req.body ?? {};
      if (!sourceItem || !Array.isArray(candidates) || candidates.length === 0) {
        res.status(400).json({
          error: 'A source item and at least one candidate item are required for AI matching.',
        });
        return;
      }

      const cappedCandidates = candidates.slice(0, 8);
      const ai = getGeminiClient();

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      const sourceImage = safeResolveImageFile(String(sourceItem.imageUrl || ''));
      if (sourceImage) {
        parts.push({ text: `SOURCE ${String(sourceItem.reportType || '').toUpperCase()} ITEM PHOTO:` });
        parts.push({ inlineData: sourceImage });
      }

      const candidateProfiles = cappedCandidates.map((cand: Record<string, unknown>, idx: number) => {
        const candImage = safeResolveImageFile(String(cand.imageUrl || ''));
        if (candImage && idx < 4) {
          parts.push({ text: `CANDIDATE ${String(cand.id || idx)} PHOTO:` });
          parts.push({ inlineData: candImage });
        }
        return {
          id: String(cand.id || ''),
          reportType: String(cand.reportType || ''),
          title: String(cand.title || ''),
          category: String(cand.category || ''),
          description: String(cand.description || ''),
          eventDate: String(cand.eventDate || ''),
          location: String(cand.location || ''),
          aiCategory: String(cand.aiCategory || ''),
          aiPrimaryColor: String(cand.aiPrimaryColor || ''),
          aiBrandOrText: String(cand.aiBrandOrText || ''),
          aiCharacteristics: Array.isArray(cand.aiCharacteristics) ? cand.aiCharacteristics : [],
        };
      });

      parts.push({
        text: JSON.stringify(
          {
            instruction:
              'Compare the SOURCE item against each CANDIDATE item. Score similarity from 0 to 100 based on category, visual appearance, color, brand/engravings, description details, location proximity, and chronological plausibility (found date should typically be on or after lost date). Return matches ordered from highest to lowest score.',
            sourceItem: {
              id: String(sourceItem.id || ''),
              reportType: String(sourceItem.reportType || ''),
              title: String(sourceItem.title || ''),
              category: String(sourceItem.category || ''),
              description: String(sourceItem.description || ''),
              eventDate: String(sourceItem.eventDate || ''),
              location: String(sourceItem.location || ''),
              aiCategory: String(sourceItem.aiCategory || ''),
              aiPrimaryColor: String(sourceItem.aiPrimaryColor || ''),
              aiBrandOrText: String(sourceItem.aiBrandOrText || ''),
              aiCharacteristics: Array.isArray(sourceItem.aiCharacteristics)
                ? sourceItem.aiCharacteristics
                : [],
            },
            candidates: candidateProfiles,
          },
          null,
          2
        ),
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are the Smart Matching Agent for Lost & Found Detective. Be rigorous and honest: do not inflate scores for unrelated items. Explain concrete matching signals, list discrepancies, and craft 2-3 private ownership verification questions.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    candidateId: { type: Type.STRING },
                    score: { type: Type.NUMBER },
                    confidence: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    matchingSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
                    discrepancies: { type: Type.ARRAY, items: { type: Type.STRING } },
                    verificationQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: [
                    'candidateId',
                    'score',
                    'confidence',
                    'explanation',
                    'matchingSignals',
                    'discrepancies',
                    'verificationQuestions',
                  ],
                },
              },
            },
            required: ['matches'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{"matches":[]}').trim());
      const matches = Array.isArray(parsed.matches) ? parsed.matches : [];
      matches.sort((a: { score: number }, b: { score: number }) => (b.score || 0) - (a.score || 0));

      res.json({ matches });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Agent 3: Ownership Verification Agent
  app.post('/api/ai/verify-ownership', async (req: Request, res: Response) => {
    try {
      const { item, questions, answers, proofNotes } = req.body ?? {};
      if (
        !item ||
        !Array.isArray(questions) ||
        !Array.isArray(answers) ||
        questions.length === 0 ||
        answers.length === 0
      ) {
        res.status(400).json({
          error: 'Item details, ownership questions, and claimant answers are required.',
        });
        return;
      }

      const ai = getGeminiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const itemImage = safeResolveImageFile(String(item.imageUrl || ''));
      if (itemImage) {
        parts.push({ inlineData: itemImage });
      }

      const qaPairs = questions.slice(0, 5).map((q: unknown, i: number) => ({
        question: String(q || ''),
        claimantAnswer: String(answers[i] || ''),
      }));

      parts.push({
        text: JSON.stringify(
          {
            task: 'Evaluate whether the claimant answers and proof notes are consistent with the reported item attributes and photograph.',
            item: {
              title: String(item.title || ''),
              category: String(item.category || ''),
              description: String(item.description || ''),
              location: String(item.location || ''),
              eventDate: String(item.eventDate || ''),
              aiPrimaryColor: String(item.aiPrimaryColor || ''),
              aiBrandOrText: String(item.aiBrandOrText || ''),
              aiCharacteristics: Array.isArray(item.aiCharacteristics) ? item.aiCharacteristics : [],
            },
            qaPairs,
            proofNotes: typeof proofNotes === 'string' ? proofNotes.slice(0, 1000) : '',
          },
          null,
          2
        ),
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are the Ownership Verification Agent. Score claim plausibility from 0 to 100 based on specificity, consistency with item details, and absence of contradictions. Output a neutral summary suitable for an administrator review queue.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verificationScore: { type: Type.NUMBER },
              recommendation: { type: Type.STRING },
              summary: { type: Type.STRING },
              matchedClues: { type: Type.ARRAY, items: { type: Type.STRING } },
              concerns: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['verificationScore', 'recommendation', 'summary', 'matchedClues', 'concerns'],
          },
        },
      });

      const verification = JSON.parse((response.text ?? '{}').trim());
      res.json({ verification });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Agent 4: Notification Agent
  app.post('/api/ai/compose-notification', async (req: Request, res: Response) => {
    try {
      const { eventType, itemTitle, contextDetails } = req.body ?? {};
      if (!eventType || !itemTitle) {
        res.status(400).json({ error: 'eventType and itemTitle are required.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Compose a concise, helpful notification (max 120 char title, max 300 char body) for a Lost & Found Detective user. Never include private verification answers. Event: ${String(eventType)}. Item: ${String(itemTitle)}. Context: ${String(contextDetails || '')}`,
        config: {
          systemInstruction:
            'You are the Notification Agent. Write clear, calm, actionable updates without revealing confidential ownership answers.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              message: { type: Type.STRING },
            },
            required: ['title', 'message'],
          },
        },
      });

      const notification = JSON.parse((response.text ?? '{}').trim());
      res.json({ notification });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lost & Found Detective server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
