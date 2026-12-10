import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DEMO_ITEMS, ITEM_CATEGORIES } from '../data/demoData';
import { analyzeItemWithGemini, uploadItemImage } from '../services/aiService';
import { createItemReport, createNotification } from '../services/firestoreService';
import {
  AiAnalysisResult,
  AuthUserSummary,
  ItemReport,
  ReportType,
} from '../types';

interface ReportFormViewProps {
  reportType: ReportType;
  user: AuthUserSummary | null;
  signingIn: boolean;
  onSignIn: () => Promise<void>;
  onItemCreated: (item: ItemReport) => void;
  onRunMatchingAfterSubmit: (item: ItemReport) => void;
}

export const ReportFormView: React.FC<ReportFormViewProps> = ({
  reportType,
  user,
  signingIn,
  onSignIn,
  onItemCreated,
  onRunMatchingAfterSubmit,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState(today);
  const [location, setLocation] = useState('');

  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');

  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AiAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedItem, setSubmittedItem] = useState<ItemReport | null>(null);

  const isLost = reportType === 'lost';
  const dateLabel = isLost ? 'Lost date' : 'Found date';

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    setAnalysisError('');
    setSubmitError('');

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setSubmitError('Please upload a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setSubmitError('Photograph size must be 4 MB or less.');
      return;
    }

    setImageMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunImageAnalysis = async () => {
    setAnalysisError('');
    if (!previewDataUrl && description.trim().length < 5 && title.trim().length < 2) {
      setAnalysisError('Upload a photograph or enter an item name and description first.');
      return;
    }

    setAnalyzing(true);
    try {
      const result = await analyzeItemWithGemini({
        title: title.trim(),
        category,
        description: description.trim(),
        imageBase64: previewDataUrl || undefined,
        imageMimeType: previewDataUrl ? imageMimeType : undefined,
      });
      setAnalysis(result);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Unable to analyze item with Gemini.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApplyAnalysis = () => {
    if (!analysis) return;
    if (!title.trim() && analysis.suggestedTitle) {
      setTitle(analysis.suggestedTitle.slice(0, 120));
    }
    if (analysis.category) {
      const matchedCategory = ITEM_CATEGORIES.find(
        (c) => c.toLowerCase() === analysis.category.toLowerCase()
      );
      if (matchedCategory) {
        setCategory(matchedCategory);
      }
    }
    if (!description.trim() && analysis.summary) {
      setDescription(analysis.summary);
    }
  };

  const validateForm = (): string | null => {
    if (title.trim().length < 2 || title.trim().length > 120) {
      return 'Item name must be between 2 and 120 characters.';
    }
    if (description.trim().length < 5 || description.trim().length > 1500) {
      return 'Description must be between 5 and 1500 characters.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
      return `Please select a valid ${dateLabel.toLowerCase()}.`;
    }
    if (location.trim().length < 2 || location.trim().length > 200) {
      return 'Location must be between 2 and 200 characters.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const validationErr = validateForm();
    if (validationErr) {
      setSubmitError(validationErr);
      return;
    }

    if (!user) {
      setSubmitError('Please sign in with Google to save your report to the database.');
      return;
    }

    setSubmitting(true);
    try {
      let uploadedImageUrl = '';
      if (previewDataUrl) {
        uploadedImageUrl = await uploadItemImage(previewDataUrl);
      }

      let finalAnalysis = analysis;
      if (!finalAnalysis && (uploadedImageUrl || description.trim().length >= 10)) {
        try {
          finalAnalysis = await analyzeItemWithGemini({
            title: title.trim(),
            category,
            description: description.trim(),
            imageBase64: previewDataUrl || undefined,
            imageMimeType: previewDataUrl ? imageMimeType : undefined,
          });
          setAnalysis(finalAnalysis);
        } catch {
          // Proceed with report submission even if optional auto-enrichment skips
        }
      }

      const created = await createItemReport({
        reportType,
        title: title.trim(),
        category,
        description: description.trim(),
        eventDate,
        location: location.trim(),
        imageUrl: uploadedImageUrl,
        aiCategory: finalAnalysis?.category || category,
        aiPrimaryColor: finalAnalysis?.primaryColor || 'Unspecified',
        aiCharacteristics: finalAnalysis?.distinctiveFeatures || [],
        aiCondition: finalAnalysis?.condition || 'Reported condition',
        aiBrandOrText: finalAnalysis?.brandOrText || 'None specified',
        aiVerificationPrompts: finalAnalysis?.suggestedVerificationQuestions || [
          'Describe a specific detail inside or on the underside of this item.',
          'What exact time and spot do you recall last seeing or finding it?',
        ],
        aiAnalyzed: Boolean(finalAnalysis),
        reporterId: user.uid,
        reporterDisplayName: user.displayName,
      });

      await createNotification({
        userId: user.uid,
        type: 'match_found',
        title: `${isLost ? 'Lost' : 'Found'} report logged: ${created.title.slice(0, 60)}`,
        message: `Your ${reportType} report at ${created.location} is now active. Run Smart Matching Agent to check against ${DEMO_ITEMS.length}+ catalog records.`,
        relatedItemId: created.id,
      });

      setSubmittedItem(created);
      onItemCreated(created);
      setTitle('');
      setDescription('');
      setLocation('');
      setPreviewDataUrl('');
      setAnalysis(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Could not save report. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">
          {isLost ? 'Report Lost Item' : 'Report Found Item'}
        </h1>
        <p className="text-sm text-slate-600">
          {isLost
            ? 'Provide details and a reference photograph so Gemini AI can scan found reports for matches.'
            : 'Log a recovered item with a photograph. Gemini AI extracts identifying traits while keeping private verification questions secure.'}
        </p>
      </div>

      {submittedItem && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-emerald-950">
                Report saved: {submittedItem.title}
              </p>
              <p className="text-xs text-emerald-800">
                Ready for Smart Matching Agent comparison against opposite-type items.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRunMatchingAfterSubmit(submittedItem)}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Run AI Match Scan Now
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="space-y-1.5">
            <label htmlFor="item-title" className="block text-sm font-medium text-slate-800">
              Item name
            </label>
            <input
              id="item-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isLost
                  ? 'e.g., Navy Leather Cardholder Wallet'
                  : 'e.g., Silver Smartwatch with Black Sport Band'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="item-category" className="block text-sm font-medium text-slate-800">
                Category
              </label>
              <select
                id="item-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="item-date" className="block text-sm font-medium text-slate-800">
                {dateLabel}
              </label>
              <input
                id="item-date"
                type="date"
                required
                max={today}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="item-location" className="block text-sm font-medium text-slate-800">
              Location
            </label>
            <input
              id="item-location"
              type="text"
              required
              maxLength={200}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Central Station Platform 4, Austin"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="item-description" className="block text-sm font-medium text-slate-800">
              Description
            </label>
            <textarea
              id="item-description"
              required
              rows={4}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe colors, brand, scuffs, stickers, accessories, or circumstances..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
            <p className="text-xs text-slate-500 text-right font-mono tabular-nums">
              {description.length} / 1500
            </p>
          </div>

          {/* Photograph Upload */}
          <div className="space-y-2">
            <label htmlFor="item-photo" className="block text-sm font-medium text-slate-800">
              Upload photograph
            </label>
            <input
              ref={fileInputRef}
              id="item-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="sr-only"
            />

            {!previewDataUrl ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileChange(e.dataTransfer.files?.[0] || null);
                }}
                className="border border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50 hover:bg-slate-100/70 transition-colors"
              >
                <ImagePlus className="w-7 h-7 text-slate-400 mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700">
                  Drop an item photo here or browse files
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  JPEG, PNG, or WebP up to 4 MB
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 px-4 py-2 text-xs font-semibold text-blue-700 bg-white border border-slate-300 hover:border-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Choose Photograph
                </button>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                <img
                  src={previewDataUrl}
                  alt="Uploaded item preview"
                  className="w-full h-56 object-cover"
                />
                <div className="p-3 flex items-center justify-between gap-3 bg-white border-t border-slate-200">
                  <span className="text-xs text-slate-600">Photograph ready for Gemini analysis</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDataUrl('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      aria-label="Remove photograph"
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {submitError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="flex-1 space-y-2">
                <p>{submitError}</p>
                {!user && (
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {signingIn ? 'Signing in...' : 'Sign in with Google'}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleRunImageAnalysis}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              )}
              {analyzing ? 'Analyzing with Gemini...' : 'Analyze with Gemini Image Agent'}
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {submitting
                ? 'Saving Report...'
                : isLost
                ? 'Submit Lost Report'
                : 'Submit Found Report'}
            </button>
          </div>
        </form>

        {/* Agent 1 Output Column */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-mono font-semibold text-blue-600">
                01. Image Analysis Agent
              </p>
              <h2 className="text-base font-semibold text-slate-900">
                Structured Gemini Extraction
              </h2>
            </div>
          </div>

          {analysisError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{analysisError}</span>
            </div>
          )}

          {analyzing && (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 text-blue-600 animate-spin mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-800">
                Inspecting photograph & extracting traits
              </p>
              <p className="text-xs text-slate-500">
                Identifying category, color, visible text, wear marks, and ownership questions.
              </p>
            </div>
          )}

          {!analyzing && !analysis && (
            <div className="py-6 space-y-3 text-sm text-slate-600">
              <p className="leading-relaxed">
                Upload a photograph or enter a description, then click{' '}
                <span className="font-semibold text-slate-900">Analyze with Gemini Image Agent</span>{' '}
                to automatically extract:
              </p>
              <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                <li>Object category & primary/secondary color palette</li>
                <li>Visible brands, stamps, or engraved markings</li>
                <li>Wear condition & distinctive physical traits</li>
                <li>Private ownership verification prompts</li>
              </ul>
            </div>
          )}

          {!analyzing && analysis && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Detected Category</p>
                  <p className="mt-1 font-semibold text-slate-900">{analysis.category}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Primary Color</p>
                  <p className="mt-1 font-semibold text-slate-900">{analysis.primaryColor}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Visible Brand / Text</p>
                  <p className="mt-1 font-semibold text-slate-900">{analysis.brandOrText}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Condition</p>
                  <p className="mt-1 font-semibold text-slate-900">{analysis.condition}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">Distinctive Characteristics</p>
                <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                  {analysis.distinctiveFeatures.map((feat, idx) => (
                    <li key={idx}>{feat}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">
                  Suggested Private Verification Prompts
                </p>
                <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                  {analysis.suggestedVerificationQuestions.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={handleApplyAnalysis}
                className="w-full px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
              >
                Auto-fill Missing Form Fields from Analysis
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
