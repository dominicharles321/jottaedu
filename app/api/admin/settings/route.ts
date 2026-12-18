import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const body = input as Record<string, unknown>;
  const bankName = typeof body.bankName === 'string' ? body.bankName.trim() : '';
  const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber.trim() : '';
  const accountName = typeof body.accountName === 'string' ? body.accountName.trim() : '';
  if (
    bankName.length > 100 ||
    accountNumber.length > 40 ||
    accountName.length > 100 ||
    ((bankName || accountNumber || accountName) &&
      (!bankName || !accountNumber || !accountName))
  ) {
    return NextResponse.json(
      { error: 'Provide all bank fields, or leave all three blank to clear the saved details.' },
      { status: 400 }
    );
  }

  try {
    await db.systemSetting.upsert({
      where: { key: 'bank_details' },
      create: { key: 'bank_details', value: { bankName, accountNumber, accountName } },
      update: { value: { bankName, accountNumber, accountName } },
    });
    await logAdminAction(admin.email, 'BANK_DETAILS_UPDATED', 'bank_details', {
      configured: Boolean(bankName && accountNumber && accountName),
    });
    return NextResponse.json({
      success: true,
      bankDetails: { bankName, accountNumber, accountName, configured: Boolean(bankName && accountNumber && accountName) },
    });
  } catch (error) {
    console.error('Admin bank settings update failed:', error);
    return NextResponse.json({ error: 'Could not save bank details.' }, { status: 500 });
  }
}
