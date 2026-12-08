import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/prisma';
import { ReviewRequestSchema } from '@/lib/review/schemas';
import { checkRateLimit } from '@/lib/review/rateLimit';
import { runReviewEngine, SecretBlockedError } from '@/lib/review/engine';
import { fetchGitHubPrInput, fetchGitHubRepoInput } from '@/lib/review/githubSource';

export const dynamic = 'force-dynamic';

function getClientKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'local-client';
}

export async function GET() {
  try {
    const reviews = await prisma.review.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        issues: {
          select: {
            id: true,
            severity: true,
            category: true,
            file: true,
          },
        },
        runs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    const items = reviews.map((review) => {
      const latestRun = review.runs[0] ?? null;
      return {
        id: review.id,
        sourceType: review.sourceType,
        sourceLabel: review.sourceLabel,
        sourceUrl: review.sourceUrl,
        owner: review.owner,
        repo: review.repo,
        pullNumber: review.pullNumber,
        healthScore: review.healthScore,
        summary: review.summary,
        createdAt: review.createdAt.toISOString(),
        counts: {
          total: review.issues.length,
          critical: review.issues.filter((i) => i.severity === 'critical').length,
          warning: review.issues.filter((i) => i.severity === 'warning').length,
          info: review.issues.filter((i) => i.severity === 'info').length,
        },
        latestRun: latestRun
          ? {
              provider: latestRun.provider,
              model: latestRun.model,
              durationMs: latestRun.durationMs,
              totalTokens: latestRun.totalTokens,
              cacheHit: latestRun.cacheHit,
            }
          : null,
      };
    });

    return NextResponse.json({ reviews: items });
  } catch (error) {
    console.error('Failed to list reviews:', error);
    return NextResponse.json({ error: 'Failed to load review history' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const clientKey = `review:${getClientKey(req)}`;
  const rate = checkRateLimit(clientKey, 20, 10 * 60 * 1000);
  if (!rate.allowed) {
    const retryAfterSec = Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: `Rate limit exceeded. Try again in ${retryAfterSec}s.` },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSec),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = ReviewRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid review request payload.',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const cookieStore = await cookies();
  const customGitHubToken = cookieStore.get('github-token')?.value;
  const customGeminiApiKey = req.headers.get('x-gemini-api-key')?.trim() || undefined;

  const resolveInput = async () => {
    if (input.mode === 'diff') {
      return {
        sourceType: 'diff' as const,
        sourceLabel: 'Pasted Diff / Code Snippet',
        sourceUrl: null,
        owner: null,
        repo: null,
        pullNumber: null,
        diffContent: input.diff!,
        sourceByPath: undefined,
      };
    }
    if (input.mode === 'pr') {
      return fetchGitHubPrInput(input.url!, customGitHubToken);
    }
    return fetchGitHubRepoInput(input.url!, customGitHubToken);
  };

  if (input.stream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const sendLine = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };

        try {
          sendLine({
            type: 'progress',
            stage: 'scanning',
            message:
              input.mode === 'diff'
                ? 'Preparing diff input...'
                : `Fetching ${input.mode.toUpperCase()} data from GitHub...`,
            percent: 5,
          });

          const resolved = await resolveInput();
          const result = await runReviewEngine({
            ...resolved,
            provider: input.provider,
            apiKey: customGeminiApiKey,
            secretAction: input.secretAction,
            forceRefresh: input.forceRefresh,
            onProgress: (event) => {
              sendLine({ type: 'progress', ...event });
            },
          });

          sendLine({ type: 'result', review: result });
        } catch (err) {
          if (err instanceof SecretBlockedError) {
            sendLine({
              type: 'error',
              code: 'SECRETS_BLOCKED',
              error: err.message,
              findings: err.findings,
            });
          } else {
            const message = err instanceof Error ? err.message : 'Code review failed.';
            sendLine({ type: 'error', error: message });
          }
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-cache, no-transform',
        'X-RateLimit-Remaining': String(rate.remaining),
      },
    });
  }

  try {
    const resolved = await resolveInput();
    const result = await runReviewEngine({
      ...resolved,
      provider: input.provider,
      apiKey: customGeminiApiKey,
      secretAction: input.secretAction,
      forceRefresh: input.forceRefresh,
    });

    return NextResponse.json(
      { review: result },
      { headers: { 'X-RateLimit-Remaining': String(rate.remaining) } }
    );
  } catch (err) {
    if (err instanceof SecretBlockedError) {
      return NextResponse.json(
        {
          error: err.message,
          code: 'SECRETS_BLOCKED',
          findings: err.findings,
        },
        { status: 422 }
      );
    }

    const message = err instanceof Error ? err.message : 'Code review failed.';
    const status = message.includes('Rate limit') ? 429 : message.includes('Invalid') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
