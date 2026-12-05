import { stat } from 'fs';
import type { FailureMetadata } from '../../../../../../shared/types.js';

export function buildFailureMetadata(err: unknown, topic: string): FailureMetadata {
    return {
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
        originalTopic: topic,
        failedAt: new Date().toISOString(),
    };
}

export type ErrorCategory = 'TRANSIENT' | 'PERMANENT'; //TRANSIENT (Temporary) — Retry it | (PERMANENT) Unfixable — Stop immediately 

export interface classifySmtpError {
    category: ErrorCategory;
    reason: string;
}

const TRANSIENT_NODE_CODES = new Set([
    'ETIMEDOUT',
    'ECONNRESET',
    'ECONNREFUSED',
    'EAI_AGAIN',
    'ESOCKET',
]);

export function classifySmtpError(err: unknown): classifySmtpError {
    const error = err as {
        code?: string;
        responseCode?: number;
        statusCode: number;
        message?: string;
    };

    const status = error?.responseCode ?? error?.statusCode;
    const code = error?.code ?? '';
    const message = error?.message ?? 'Unknown SMTP error';

    // Network / socket hiccups -> retry
    if (TRANSIENT_NODE_CODES.has(code)) {
        return {
            category: 'TRANSIENT',
            reason: `${code}: ${message}`
        };
    }
    // HTTP / SMTP status codes
    if (typeof status === 'number') {
        if (
            status === 429 ||
            (status >= 400 && status <= 499 && status !== 400 && status !== 401 && status !== 403 && status !== 404) ||
            status === 500 ||
            status === 502 ||
            status === 503 ||
            status === 504
        ) {
            return { category: 'TRANSIENT', reason: `Code ${status}: ${message}` };
        }
        if (status === 400 || status === 401 || status === 403 || status === 404 || status >= 505) {
            return { category: 'PERMANENT', reason: `Code ${status}: ${message}` };
        }
    }

    // invalid-recipient errors -> stop task 
    if (code === 'EAUTH' || code === 'EENVELOPE') {
        return { category: 'PERMANENT', reason: `${code}: ${message}` };
    }

    // Unknown error retry again
    return { category: 'TRANSIENT', reason: message };

}

