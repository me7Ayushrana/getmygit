import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { serializeReviewRecord } from '@/lib/review/serialize';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const record = await prisma.review.findUnique({
      where: { id },
      include: {
        issues: true,
        runs: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });

    if (!record) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    return NextResponse.json({ review: serializeReviewRecord(record) });
  } catch (error) {
    console.error('Failed to get review:', error);
    return NextResponse.json({ error: 'Failed to load review' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const existing = await prisma.review.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    await prisma.review.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete review:', error);
    return NextResponse.json({ error: 'Failed to delete review' }, { status: 500 });
  }
}
