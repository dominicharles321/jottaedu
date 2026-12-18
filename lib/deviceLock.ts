import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { Access } from '@prisma/client';
import type { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const DEVICE_COOKIE_NAME = 'jotta_device_sig';

const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function getSigningSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error('NEXTAUTH_SECRET must be configured to sign device cookies.');
  }
  return secret;
}

export function signDeviceId(deviceId: string): string {
  const signature = createHmac('sha256', getSigningSecret()).update(deviceId).digest('hex');
  return `${deviceId}.${signature}`;
}

export function verifyDeviceCookie(value?: string): string | null {
  if (!value) return null;
  const separator = value.lastIndexOf('.');
  if (separator <= 0) return null;

  const deviceId = value.slice(0, separator);
  const providedSignature = value.slice(separator + 1);
  if (!deviceId || !/^[a-f0-9]{64}$/i.test(providedSignature)) return null;

  const expectedSignature = createHmac('sha256', getSigningSecret()).update(deviceId).digest();
  const actualSignature = Buffer.from(providedSignature, 'hex');
  if (actualSignature.length !== expectedSignature.length) return null;
  return timingSafeEqual(expectedSignature, actualSignature) ? deviceId : null;
}

export function setDeviceCookie(response: NextResponse, deviceId: string): void {
  response.cookies.set(DEVICE_COOKIE_NAME, signDeviceId(deviceId), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: DEVICE_COOKIE_MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
  });
}

type DeviceCheckResult =
  | { hasActivePass: false; status: 'NO_PASS' }
  | { hasActivePass: true; status: 'OK'; access: Access; setDeviceId?: string }
  | {
      hasActivePass: false;
      status: 'DEVICE_LOCKED';
      movesUsed: number;
      movesRemaining: number;
      access: Access;
    };

export async function checkUserAccessAndDevice(userId: string): Promise<DeviceCheckResult> {
  const access = await db.access.findUnique({ where: { userId } });
  if (!access || access.until <= new Date()) {
    return { hasActivePass: false, status: 'NO_PASS' };
  }

  getSigningSecret();
  const cookieDeviceId = verifyDeviceCookie(cookies().get(DEVICE_COOKIE_NAME)?.value);
  if (access.deviceId === null) {
    const boundDeviceId = cookieDeviceId ?? randomUUID();
    const boundAccess = await db.access.update({
      where: { userId },
      data: { deviceId: boundDeviceId },
    });
    return {
      hasActivePass: true,
      status: 'OK',
      access: boundAccess,
      setDeviceId: boundDeviceId,
    };
  }

  if (cookieDeviceId === access.deviceId) {
    return { hasActivePass: true, status: 'OK', access };
  }

  return {
    hasActivePass: false,
    status: 'DEVICE_LOCKED',
    movesUsed: access.movesUsed,
    movesRemaining: Math.max(0, 2 - access.movesUsed),
    access,
  };
}
