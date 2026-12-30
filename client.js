const SUPABASE_URL = "https://kpgmhicedrnhuryfwvim.supabase.co";
const SUPABASE_KEY = "sb_publishable_-2rzuGEeeHVazLPaGZ4uAQ_BA3pikRp";

// Capture callback state before the SDK consumes the URL fragment.
const fragment = new URLSearchParams(location.hash.slice(1));
const query = new URLSearchParams(location.search);
export const recovery = fragment.get('type') === 'recovery';
export const linkError = fragment.has('error') || query.has('error') ||
    fragment.has('error_code') || query.has('error_code');
export const loginURL = new URL('login.html', location.href).href;
export const byId = id => document.getElementById(id);

export function connect() {
    if (!window.supabase) throw new Error('Sign-in library unavailable. Reload this page.');
    return window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
}

export function unwrap({data, error}) {
    if (error) throw error;
    return data;
}

export function message(error) {
    if (error.status === 429) return 'Too many attempts. Wait a few minutes before trying again.';
    if (error.code === 'email_not_confirmed') return 'Confirm your email first. You can resend the link below.';
    if (error.code === 'invalid_credentials' || error.message === 'Invalid login credentials') return 'Check your email and password or reset your password.';
    if (/fetch|network|timeout/i.test(error.message)) return 'Could not reach Supabase. Check your connection and retry.';
    return error.message || 'Request failed. Please try again.';
}
