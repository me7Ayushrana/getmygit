import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { serializeReviewRecord } from '@/lib/review/serialize';
import { exportToMarkdown, exportToSarif } from '@/lib/review/exporters';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const format = req.nextUrl.searchParams.get('format') || 'md';

    if (format !== 'md' && format !== 'sarif') {
      return NextResponse.json(
        { error: 'Unsupported export format. Use format=md or format=sarif.' },
        { status: 400 }
      );
    }

    const record = await prisma.review.findUnique({
      where: { id },
      include: {
        issues: true,
        runs: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!record) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    const serialized = serializeReviewRecord(record);

    if (format === 'sarif') {
      const sarif = exportToSarif(serialized);
      return new NextResponse(JSON.stringify(sarif, null, 2), {
        headers: {
          'Content-Type': 'application/sarif+json; charset=utf-8',
          'Content-Disposition': `attachment; filename="review-${id}.sarif.json"`,
        },
      });
    }

    const markdown = exportToMarkdown(serialized);
    return new NextResponse(markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="review-${id}.md"`,
      },
    });
  } catch (error) {
    console.error('Export review error:', error);
    return NextResponse.json({ error: 'Failed to export review' }, { status: 500 });
  }
}
