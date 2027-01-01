import { NextResponse } from 'next/server';
import type { ApiErrorBody } from '@/lib/types';

/** JSON error response matching the shared `ApiErrorBody` contract. */
export function apiError(status: number, code: string, message: string): NextResponse<ApiErrorBody> {
  return NextResponse.json<ApiErrorBody>(
    { error: { code, message } },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}
