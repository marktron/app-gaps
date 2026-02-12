'use client';

import { useState } from 'react';

interface Theme {
  title: string;
  summary: string;
  quote: string;
  impact: 'High' | 'Medium' | 'Low';
  feature: string;
  userSegment: string;
  frequencyEstimate: string;
  marketOpportunity: string;
  monetizationAngle: string;
}

interface PrioritizedTheme {
  title: string;
  impact: 'High' | 'Medium' | 'Low';
  opportunityScore: number;
}

interface AnalysisResponse {
  themes: Theme[];
  prioritizedThemes: PrioritizedTheme[];
  appInfo?: {
    name: string;
    description: string;
    averageUserRating: number | null;
    userRatingCount: number | null;
    artworkUrl512: string | null;
  };
}

export default function Home() {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [prioritizedThemes, setPrioritizedThemes] = useState<PrioritizedTheme[]>([]);
  const [appInfo, setAppInfo] = useState<{
    name: string;
    description: string;
    averageUserRating: number | null;
    userRatingCount: number | null;
    artworkUrl512: string | null;
  } | null>(null);
  const [showFullDescription, setShowFullDescription] = useState(false);

  function isValidAppStoreInput(input: string): boolean {
    if (!input || typeof input !== 'string') return false;
    // Check for App Store ID (7-12 digits)
    if (/^\d{7,12}$/.test(input.trim())) return true;
    // Check for App Store URL containing /id<digits>
    if (/\/id\d{7,12}/.test(input)) return true;
    return false;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidAppStoreInput(input)) {
      setError('Please enter a valid App Store URL or App Store ID');
      return;
    }

    setIsLoading(true);
    setError(null);
    setThemes([]);
    setPrioritizedThemes([]);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ input }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to analyze reviews');
      }

      const data = await response.json();
      console.log('🔔 Received data:', data);

      if (!data.themes || !Array.isArray(data.themes)) {
        throw new Error('Invalid response format: missing themes array');
      }

      setThemes(data.themes);
      setPrioritizedThemes(data.prioritizedThemes || []);
      setAppInfo(data.appInfo || null);
    } catch (err) {
      console.error('🚨 Error:', err);
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  const getImpactColor = (impact: string) => {
    switch (impact) {
      case 'High':
        return 'text-red-600';
      case 'Medium':
        return 'text-yellow-600';
      case 'Low':
        return 'text-green-600';
      default:
        return 'text-gray-600';
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <header className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            App Store Review Insights
          </h1>
          <p className="text-gray-600">
            Analyze App Store reviews to discover unmet user needs
          </p>
        </header>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mb-8">
          <div className="flex gap-4">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste an iOS App Store URL or App Store ID"
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 placeholder-gray-500"
            />
            <button
              type="submit"
              disabled={isLoading || !input}
              className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Analyzing…' : 'Analyze'}
            </button>
          </div>
        </form>

        {/* Loading State */}
        {isLoading && (
          <div className="text-center py-8">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent"></div>
            <p className="mt-2 text-gray-600">Analyzing reviews…</p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-8">
            <p>{error}</p>
            <button
              onClick={() => setError(null)}
              className="mt-2 text-red-600 hover:text-red-800"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Results */}
        {themes.length > 0 && (
          <div className="space-y-8">
            {/* App Info */}
            {appInfo && (
              <div className="bg-white rounded-lg shadow p-6 mb-6">
                {appInfo.artworkUrl512 && (
                  <img
                    src={appInfo.artworkUrl512}
                    alt={appInfo.name + ' app icon'}
                    className="w-20 h-20 rounded-2xl mb-4 mx-auto shadow-md"
                    width={80}
                    height={80}
                  />
                )}
                <h2 className="text-2xl font-bold text-gray-900 text-center mb-2">{appInfo.name}</h2>
                {(appInfo.averageUserRating !== null && appInfo.userRatingCount !== null) && (
                  <p className="text-gray-800  text-center mb-2">
                    Rating: {appInfo.averageUserRating.toFixed(2)} ({appInfo.userRatingCount.toLocaleString()} reviews)
                  </p>
                )}
                <p className="text-gray-700 font-bold mb-2">App Description</p>
                {(() => {
                  const lines = appInfo.description.split('\n');
                  const shouldTruncate = lines.length > 3;
                  const visibleLines = showFullDescription ? lines : lines.slice(0, 3);
                  return (
                    <>
                      <p className="text-gray-700 whitespace-pre-line">{visibleLines.join('\n')}</p>
                      {shouldTruncate && (
                        <button
                          className="mt-2 text-blue-600 hover:underline text-sm"
                          onClick={() => setShowFullDescription(v => !v)}
                        >
                          {showFullDescription ? 'Show less' : 'Show more'}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
            {/* Prioritized Themes */}
            <div className="bg-white text-gray-900 rounded-lg shadow p-6">
              <h2 className="text-xl font-semibold mb-4">Product Opportunities (Ranked)</h2>
              <ol className="list-decimal list-inside space-y-3">
                {prioritizedThemes.map((theme, index) => (
                  <li key={index} className="text-gray-700">
                    <span className="font-medium">{theme.title}</span>
                    {' '}
                    <span className={`font-medium ${getImpactColor(theme.impact)}`}>({theme.impact})</span>
                    {theme.opportunityScore != null && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                        Score: {theme.opportunityScore}/10
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>

            {/* Detailed Themes */}
            <div className="space-y-6">
              {themes.map((theme, index) => (
                <div key={index} className="bg-white rounded-lg shadow p-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg text-gray-900 font-semibold">{theme.title}</h3>
                    <span className={`font-medium text-sm ${getImpactColor(theme.impact)}`}>
                      {theme.impact} Impact
                    </span>
                  </div>
                  <div className="space-y-4">
                    <p className="text-gray-700">{theme.summary}</p>
                    <blockquote className="border-l-4 border-gray-200 pl-4 italic text-gray-600">
                      &ldquo;{theme.quote}&rdquo;
                    </blockquote>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                      {theme.userSegment && (
                        <div className="bg-gray-50 rounded p-3">
                          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Target Users</p>
                          <p className="text-sm text-gray-800">{theme.userSegment}</p>
                        </div>
                      )}
                      {theme.frequencyEstimate && (
                        <div className="bg-gray-50 rounded p-3">
                          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Frequency</p>
                          <p className="text-sm text-gray-800">{theme.frequencyEstimate}</p>
                        </div>
                      )}
                      {theme.marketOpportunity && (
                        <div className="bg-gray-50 rounded p-3">
                          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Market Opportunity</p>
                          <p className="text-sm text-gray-800">{theme.marketOpportunity}</p>
                        </div>
                      )}
                      {theme.monetizationAngle && (
                        <div className="bg-gray-50 rounded p-3">
                          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Monetization</p>
                          <p className="text-sm text-gray-800">{theme.monetizationAngle}</p>
                        </div>
                      )}
                    </div>

                    <div className="bg-blue-50 rounded p-3 mt-2">
                      <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-1">Product Opportunity</p>
                      <p className="text-sm text-gray-900 font-medium">{theme.feature}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
