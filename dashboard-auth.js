import { connect, unwrap } from './client.js';

export const expired = () => location.replace('login.html?expired');

export async function authenticate() {
    const client = connect();
    const {session} = unwrap(await client.auth.getSession());
    if (!session) return expired();
    const {user} = unwrap(await client.auth.getUser());
    if (!user || user.id !== session.user.id) return expired();
    client.auth.onAuthStateChange((event, current) => {
        if (event === 'SIGNED_OUT' || !current || current.user.id !== user.id) {
            document.body.hidden = true;
            if (event === 'SIGNED_OUT') location.replace('login.html');
            else expired();
        }
    });
    return {client, id: user.id};
}
