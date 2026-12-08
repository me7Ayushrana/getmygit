import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { serializeReviewRecord } from '@/lib/review/serialize';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const owner = req.nextUrl.searchParams.get('owner');
  const repo = req.nextUrl.searchParams.get('repo');

  if (!owner || !repo) {
    return NextResponse.json({ error: 'owner and repo query parameters are required' }, { status: 400 });
  }

  try {
    const record = await prisma.review.findFirst({
      where: {
        owner,
        repo,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        issues: true,
        runs: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!record) {
      return NextResponse.json({ review: null });
    }

    return NextResponse.json({ review: serializeReviewRecord(record) });
  } catch (error) {
    console.error('Lookup review by repo error:', error);
    return NextResponse.json({ error: 'Failed to load repository review' }, { status: 500 });
  }
}
