import { NextResponse } from 'next/server';
import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

interface Review {
  author: {
    uri: { label: string };
    name: { label: string };
    label: string;
  };
  updated: { label: string };
  'im:rating': { label: string };
  'im:version': { label: string };
  id: { label: string };
  title: { label: string };
  content: {
    label: string;
    attributes: { type: string };
  };
  link: {
    attributes: {
      rel: string;
      href: string;
    };
  };
  'im:voteSum': { label: string };
  'im:contentType': { attributes: { term: string; label: string } };
  'im:voteCount': { label: string };
}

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

interface RSSResponse {
  feed: {
    entry: Review[];
  };
}

// Constants
const MAX_REVIEWS = 100;
const MAX_TOKENS_PER_REVIEW = 1000;
const MAX_TOTAL_TOKENS = 6000;
const RSS_PAGES = 10;
const RSS_DELAY_MS = 100;
const MAX_REVIEWS_TOTAL = 500;

// Error types
class AppError extends Error {
  constructor(message: string, public status: number = 500) {
    super(message);
    this.name = 'AppError';
  }
}

class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400);
    this.name = 'ValidationError';
  }
}

class APIConnectionError extends AppError {
  constructor(message: string) {
    super(message, 503);
    this.name = 'APIConnectionError';
  }
}

// Helper function to estimate tokens (rough approximation)
function estimateTokens(text: string): number {
  // Average of 4 characters per token
  return Math.ceil(text.length / 4);
}

// Helper function to truncate text to a maximum number of tokens
function truncateToTokens(text: string, maxTokens: number): string {
  const estimatedTokens = estimateTokens(text);
  if (estimatedTokens <= maxTokens) return text;
  
  // Truncate to approximately maxTokens
  const maxChars = maxTokens * 4;
  return text.slice(0, maxChars) + '…';
}

async function fetchReviewsPage(appId: string, page: number): Promise<Review[]> {
  const url = `https://itunes.apple.com/us/rss/customerreviews/page=${page}/id=${appId}/sortBy=mostRecent/json`;
  
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': process.env.APPLE_RSS_USER_AGENT || 'AppStoreReviewAnalyzer/1.0',
      },
    });

    if (!response.ok) {
      console.error(`🚨 Failed to fetch page ${page}: ${response.status}`);
      return [];
    }

    const data: RSSResponse = await response.json();
    return data.feed?.entry || [];
  } catch (error) {
    console.error(`🚨 Error fetching page ${page}:`, error);
    return [];
  }
}

async function analyzeReviewsWithGPT(reviews: string[], ratingContext: string): Promise<{ themes: Theme[], prioritizedThemes: PrioritizedTheme[] }> {
  try {
    if (!process.env.OPENAI_API_KEY) {
      throw new ValidationError('OpenAI API key is not configured');
    }

    // Process reviews to fit within token limits
    const processedReviews = reviews
      .slice(0, MAX_REVIEWS)
      .map(review => truncateToTokens(review, MAX_TOKENS_PER_REVIEW));

    // Calculate total tokens in processed reviews
    const totalReviewTokens = processedReviews.reduce((sum, review) => sum + estimateTokens(review), 0);

    // Check if we're within the total token limit
    let currentTokenCount = totalReviewTokens;
    if (currentTokenCount > MAX_TOTAL_TOKENS) {
      console.warn(`⚠️ Total tokens (${currentTokenCount}) exceeds limit (${MAX_TOTAL_TOKENS}), truncating reviews`);
      // Keep reducing reviews until we're under the limit
      while (currentTokenCount > MAX_TOTAL_TOKENS && processedReviews.length > 0) {
        const removed = processedReviews.pop();
        if (removed) {
          currentTokenCount -= estimateTokens(removed);
        }
      }
    }

    const prompt = `You are analyzing App Store reviews to identify concrete product opportunities for a new market entrant. Focus on recurring frustrations and unmet needs that represent real business opportunities — not minor UI bugs or customer service complaints.

${ratingContext}

Analyze these reviews and return a JSON object in EXACTLY this format:

{
  "themes": [
    {
      "title": "Short descriptive title of the unmet need",
      "summary": "2-3 sentence description of the problem users face and why current solutions fall short",
      "quote": "Verbatim quote from a review that best illustrates this pain point",
      "impact": "High|Medium|Low",
      "feature": "Specific product feature or standalone product that could address this need",
      "userSegment": "Who specifically is affected (e.g. 'power users who rely on offline access', 'small business owners managing teams')",
      "frequencyEstimate": "How commonly this theme appears across reviews (e.g. 'Mentioned in ~20% of negative reviews', 'Recurring theme in 1-2 star reviews')",
      "marketOpportunity": "Why this represents a viable business opportunity — consider willingness to pay, market size, and competitive gap",
      "monetizationAngle": "How a new product addressing this need could make money (e.g. 'Premium subscription for advanced features', 'Freemium with team/enterprise tier')"
    }
  ],
  "prioritizedThemes": [
    {
      "title": "string",
      "impact": "High|Medium|Low",
      "opportunityScore": 1-10
    }
  ]
}

Requirements:
- Return 5-7 themes, ordered from most to least impactful
- Focus on themes that suggest real PRODUCT OPPORTUNITIES, not minor complaints
- Prioritize themes where: (a) many users mention the issue, (b) users express strong frustration or willingness to switch, (c) the gap suggests a standalone product or significant feature opportunity
- Deprioritize: one-off complaints, customer support issues, pricing gripes without feature context, cosmetic UI preferences
- "quote" must be a VERBATIM quote from the reviews — do not fabricate or paraphrase
- "opportunityScore" is 1-10 where 10 = massive market gap with clear demand, 1 = nice-to-have
- Prioritized themes must be sorted by opportunityScore descending
- Return ONLY valid JSON, no markdown fences or extra text

Reviews:
${processedReviews.join('\n\n')}`;

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: "You are a senior product strategist and venture analyst specializing in mobile app markets. You identify gaps in existing products that represent real business opportunities. You think like a founder evaluating whether to build a competing product: you care about frequency of the pain point, willingness to pay, market size, and defensibility. You must respond with a valid JSON object in the exact format specified, with no additional text or explanations."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: 3000
    });

    const response = completion.choices[0]?.message?.content || '';
    
    try {
      // Clean the response to ensure it's valid JSON
      const cleanedResponse = response.trim().replace(/^```json\n?|\n?```$/g, '');
      const parsedResponse = JSON.parse(cleanedResponse);
      
      return {
        themes: parsedResponse.themes || [],
        prioritizedThemes: parsedResponse.prioritizedThemes || []
      };
    } catch (error) {
      console.error('🚨 Error parsing JSON response:', error);
      console.error('🚨 Raw response:', response);
      throw new ValidationError('Failed to parse analysis response');
    }
  } catch (error) {
    console.error('🚨 Error analyzing reviews with GPT:', error);
    if (error instanceof AppError) {
      throw error;
    }
    throw new APIConnectionError('Failed to analyze reviews');
  }
}

// Helper function to fetch app info from iTunes Lookup API
async function fetchAppInfo(appId: string): Promise<{ name: string; description: string; averageUserRating: number | null; userRatingCount: number | null; artworkUrl512: string | null }> {
  const url = `https://itunes.apple.com/lookup?id=${appId}&country=us&entity=software`;
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': process.env.APPLE_RSS_USER_AGENT || 'AppStoreReviewAnalyzer/1.0',
      },
    });
    if (!response.ok) {
      console.error(`🚨 Failed to fetch app info: ${response.status}`);
      return { name: '', description: '', averageUserRating: null, userRatingCount: null, artworkUrl512: null };
    }
    const data = await response.json();
    const result = data.results && data.results[0];
    return {
      name: result?.trackName || '',
      description: result?.description || '',
      averageUserRating: typeof result?.averageUserRating === 'number' ? result.averageUserRating : null,
      userRatingCount: typeof result?.userRatingCount === 'number' ? result.userRatingCount : null,
      artworkUrl512: typeof result?.artworkUrl512 === 'string' ? result.artworkUrl512 : null,
    };
  } catch (error) {
    console.error('🚨 Error fetching app info:', error);
    return { name: '', description: '', averageUserRating: null, userRatingCount: null, artworkUrl512: null };
  }
}

export async function POST(request: Request) {
  try {
    const { input } = await request.json();

    if (!input || typeof input !== 'string') {
      throw new ValidationError('Missing or invalid input. Please provide an App Store URL or App Store ID.');
    }

    let appId: string | null = null;

    // Check if input is a numeric App Store ID (7-12 digits typical for App Store IDs)
    if (/^\d{7,12}$/.test(input.trim())) {
      appId = input.trim();
    } else {
      // Try to extract appId from URL
      const match = input.match(/\/id(\d{7,12})/);
      if (match) {
        appId = match[1];
      }
    }

    if (!appId) {
      throw new ValidationError('Invalid input. Please provide a valid App Store URL or App Store ID.');
    }
    
    // Fetch app info
    const appInfo = await fetchAppInfo(appId);
    
    const allReviews: Review[] = [];
    
    // Fetch reviews from pages 1-10
    for (let page = 1; page <= RSS_PAGES; page++) {
      const reviews = await fetchReviewsPage(appId, page);
      
      if (reviews.length === 0) {
        break;
      }

      allReviews.push(...reviews);

      // Stop if we have enough reviews
      if (allReviews.length >= MAX_REVIEWS_TOTAL) {
        allReviews.length = MAX_REVIEWS_TOTAL;
        break;
      }

      // Add a small delay between requests to avoid rate limiting
      if (page < RSS_PAGES) {
        await new Promise(resolve => setTimeout(resolve, RSS_DELAY_MS));
      }
    }

    // Compute rating distribution for context
    const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const review of allReviews) {
      const rating = parseInt(review['im:rating']?.label || '0', 10);
      if (rating >= 1 && rating <= 5) {
        ratingDistribution[rating]++;
      }
    }

    // Extract review content, sorting so low-rating reviews come first
    // (they contain the strongest product gap signals)
    const sortedReviews = [...allReviews].sort((a, b) => {
      const ratingA = parseInt(a['im:rating']?.label || '5', 10);
      const ratingB = parseInt(b['im:rating']?.label || '5', 10);
      return ratingA - ratingB;
    });

    const reviewContents = sortedReviews
      .map(review => {
        const rating = review['im:rating']?.label || '0';
        const title = review.title?.label || '';
        const content = review.content?.label || '';
        return `[Rating: ${rating}/5] ${title}\n${content}`;
      })
      .filter((content): content is string => typeof content === 'string' && content.length > 0);

    // Build rating context string for the prompt
    const totalReviews = allReviews.length;
    const ratingContext = `Rating distribution across ${totalReviews} fetched reviews:\n` +
      Object.entries(ratingDistribution)
        .map(([stars, count]) => `  ${stars}-star: ${count} reviews (${totalReviews > 0 ? Math.round(count / totalReviews * 100) : 0}%)`)
        .join('\n');

    // Analyze reviews with GPT
    const analysis = await analyzeReviewsWithGPT(reviewContents, ratingContext);

    // Return appInfo in the response
    return NextResponse.json({ ...analysis, appInfo });

  } catch (error) {
    console.error('🚨 Error processing request:', error);
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message, themes: [], prioritizedThemes: [] },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: 'Failed to process request', themes: [], prioritizedThemes: [] },
      { status: 500 }
    );
  }
} 