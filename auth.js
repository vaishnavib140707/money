import { byId, connect, linkError, loginURL, message, recovery, unwrap } from './client.js';

const email = byId('email');
const password = byId('password');
const status = byId('authMessage');
const submit = byId('authSubmit');
const toggle = byId('switchAuth');
const labels = {
    login: ['Welcome back', 'Sign in'],
    signup: ['Create your account', 'Create account'],
    forgot: ['Reset password', 'Send reset link'],
    resend: ['Email confirmation', 'Resend confirmation'],
    recovery: ['Choose a new password', 'Update password']
};
let mode = 'login';
let auth;
let needsConfirmation = false;

function show(next, notice = '') {
    mode = next;
    [byId('authTitle').textContent, submit.textContent] = labels[mode];
    password.value = '';
    password.disabled = password.parentElement.hidden = ['forgot', 'resend'].includes(mode);
    email.disabled = email.parentElement.hidden = mode === 'recovery';
    password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    password.minLength = mode === 'login' ? 1 : 8;
    password.parentElement.firstChild.textContent = mode === 'login' ? 'Password' : 'New password (8+ characters)';
    toggle.textContent = mode === 'login' ? 'Create account' : 'Back to sign in';
    toggle.hidden = mode === 'recovery';
    byId('forgot').hidden = mode !== 'login';
    byId('resend').hidden = mode !== 'login' || !needsConfirmation;
    status.textContent = notice;
}

function busy(value) {
    document.querySelectorAll('button').forEach(button => button.disabled = value);
}

toggle.onclick = () => show(mode === 'login' ? 'signup' : 'login');
byId('forgot').onclick = () => show('forgot');
byId('resend').onclick = () => show('resend');

byId('authForm').onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    busy(true);
    status.textContent = 'Please wait…';
    const credentials = { email: email.value.trim(), password: password.value };
    const options = { emailRedirectTo: loginURL };
    try {
        if (mode === 'recovery') {
            unwrap(await auth.updateUser({ password: password.value }));
            unwrap(await auth.signOut({ scope: 'local' }));
            show('login', 'Password updated. Sign in with your new password.');
        } else if (mode === 'forgot') {
            unwrap(await auth.resetPasswordForEmail(credentials.email, { redirectTo: loginURL }));
            show('login', 'If registered, check your inbox for a reset link. Email delivery may be limited.');
        } else if (mode === 'resend') {
            unwrap(await auth.resend({ type: 'signup', email: credentials.email, options }));
            show('login', 'Confirmation requested. Email delivery may be limited.');
        } else {
            const result = mode === 'signup'
                ? await auth.signUp({ ...credentials, options })
                : await auth.signInWithPassword(credentials);
            const {session, user} = unwrap(result);
            if (session) {
                status.textContent = mode === 'signup'
                    ? 'Account created. Opening your dashboard…'
                    : 'Opening your dashboard…';
                return location.replace('index.html');
            }
            // Only Supabase can issue a session. A user record alone is never enough.
            needsConfirmation = mode === 'signup' && Boolean(user?.confirmation_sent_at)
                && !user.email_confirmed_at;
            show('login', needsConfirmation
                ? 'Check your email to confirm your account before signing in. Email delivery may be limited.'
                : 'No session received. Try signing in or check your browser storage settings.');
        }
    } catch (error) {
        if (error.code === 'email_not_confirmed') {
            needsConfirmation = true;
            show('login', message(error));
        } else {
            status.textContent = message(error);
        }
    } finally {
        busy(false);
    }
};

async function start() {
    try {
        auth = connect().auth;
        const {session} = unwrap(await auth.getSession());
        if (linkError || (recovery && !session)) {
            history.replaceState(null, '', loginURL);
            show('login', 'This link is invalid or expired. Request a new link.');
        } else if (recovery) {
            show('recovery');
        } else if (session) {
            unwrap(await auth.getUser());
            return location.replace('index.html');
        } else {
            show('login', new URLSearchParams(location.search).has('expired') ? 'Session ended. Sign in again.' : '');
        }
    } catch (error) {
        show('login', message(error));
    }
    if (auth) busy(false);
}
start();

// Opening an email link in an existing login tab can change only the fragment.
window.addEventListener('hashchange', () => {
    if (/access_token=|error=|error_code=/.test(location.hash)) location.reload();
});
