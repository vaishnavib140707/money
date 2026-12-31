"""Run from the repository root. Stub HTTPS at the browser boundary, keeping the real SDK."""
import json
import shutil
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect


class Site(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith('/money/'):
            return self.send_error(404)
        self.path = self.path[6:]
        super().do_GET()

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), Site)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}/money/'
user = {'id': 'test-user', 'email': 'test@example.com', 'aud': 'authenticated'}
session = dict(access_token='mock-token', refresh_token='mock-refresh', token_type='bearer',
               expires_in=3600, expires_at=int(time.time())+3600, user=user)
rows = {}
seen = []
errors = []
fail = False
signup_response = dict(user, confirmation_sent_at="2026-01-01T00:00:00Z")


def simulate(route):
    req = route.request
    url = urlparse(req.url)
    path = url.path.split('/')[-1]
    body = req.post_data_json if req.post_data else {}
    seen.append(path)
    if path in ('signup', 'recover', 'resend'):
        assert parse_qs(url.query)['redirect_to'] == [base+'login.html']
    if '/auth/' in url.path:
        if path == 'token' and body.get('password') == 'wrong':
            return route.fulfill(status=400, json={'code':'invalid_credentials','message':'Invalid login credentials'})
        if path == 'user' and req.method == 'PUT':
            assert body['password'] == 'new-password'
            seen.append('updated')
        return route.fulfill(json={'token':session,'user':user,'signup':signup_response}.get(path, {}))
    assert path in ('monthly_budgets', 'savings_goals')
    assert req.headers['authorization'] == 'Bearer mock-token'
    filters = parse_qs(url.query)
    if req.method == 'POST':
        assert body['user_id'] == user['id']
    else:
        assert filters['user_id'] == ['eq.' + user['id']]
    month = body.get('month') or filters.get('month',['eq.'])[0][3:]
    key = (path,month)
    if req.method == 'GET':
        if path == 'monthly_budgets' and not month:
            data = [v for (table,_),v in rows.items() if table == path]
            start = int(filters.get('offset',['0'])[0])
            return route.fulfill(json=data[start:])
        return route.fulfill(json=[rows[key]] if key in rows else [])
    if fail:
        return route.fulfill(status=403,json={'message':'Save denied'})
    rows.setdefault(key,{}).update(body)
    route.fulfill(json=rows[key])


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    page.set_default_timeout(4000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda dialog: dialog.accept())
    page.route('https://**/*', simulate)
    loc = page.locator

    def layout():
        for width in (320, 390, 768, 1440):
            page.set_viewport_size({'width':width,'height':850})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width

    def ready():
        expect(loc('#status')).to_have_text('Connected to Supabase',timeout=4000)
        expect(loc('#overview')).to_be_visible()

    def add(form, value, name=None):
        if name is not None:
            loc(form+' [name=description]').fill(name)
        loc(form+' [name=amount]').fill(value)
        loc(form+' button').click()
        ready()

    page.goto(base+'index.html')
    page.wait_for_url(base+'login.html?expired')
    layout()
    loc('#switchAuth').click()
    loc('#email').fill(user['email'])
    loc('#password').fill('example-password')
    loc('#authSubmit').click()
    expect(loc('#authMessage')).to_contain_text('confirm your account')
    for button in ('resend','forgot'):
        loc('#'+button).click()
        loc('#authSubmit').click()
        expect(loc('#authMessage')).to_contain_text('Confirmation requested' if button == 'resend' else 'reset link')
    loc('#password').fill('wrong')
    loc('#authSubmit').click()
    expect(loc('#authMessage')).to_contain_text('Check your email')
    loc('#password').fill('example-password')
    loc('#authSubmit').click()
    page.wait_for_url(base+'index.html')
    ready()
    loc('#incomeForm input').fill('-5')
    loc('#incomeForm button').click()
    expect(loc('#status')).to_contain_text('valid rupee amount')
    assert not rows
    add('#incomeForm','3000')
    add('#billForm','100','Phone')
    add('#expenseForm','20','<img src=x onerror=alert(1)>')
    expect(loc('#expenseList img')).to_have_count(0)
    add('#goalForm','500','Trip')
    loc('#goalsList input').fill('50')
    loc('#goalsList form button').click()
    ready()
    page.reload()
    ready()
    expect(loc('#balance')).to_have_text('₹2,880.00')
    expect(loc('#goalsList')).to_contain_text('₹50.00')
    layout()
    loc('#prevMonth').click()
    ready()
    loc('#nextMonth').click()
    ready()
    with page.expect_download() as download:
        loc('#exportBackup').click()
    backup = json.loads(download.value.path().read_text())
    assert len(backup['budgets']) == 1 and backup['goals'][0]['saved'] == 50
    fail = True
    loc('#incomeForm input').fill('4000')
    loc('#incomeForm button').click()
    expect(loc('#status')).to_contain_text('Save denied')
    expect(loc('#balance')).to_have_text('₹2,880.00')
    fail = False
    loc('#expenseList button').click()
    ready()
    expect(loc('#balance')).to_have_text('₹2,900.00')
    loc('#closeDayButton').click()
    ready()
    expect(loc('#closeDayButton')).to_be_disabled()
    # A competing edit must not be overwritten by a stale tab.
    budget = next(v['budget_data'] for (table,_),v in rows.items() if table == 'monthly_budgets')
    budget['income'] = 3100
    loc('#incomeForm input').fill('4200')
    loc('#incomeForm button').click()
    expect(loc('#status')).to_contain_text('changed elsewhere')
    assert budget['income'] == 3100
    page.reload()
    ready()
    expect(loc('#totalIncome')).to_have_text('₹3,100.00')
    loc('#logoutButton').click()
    page.wait_for_url('**/login.html*')
    page.goto(base+'login.html#error=access_denied&error_code=otp_expired')
    expect(loc('#authMessage')).to_contain_text('expired')
    page.goto(base+'login.html#access_token=mock-token&refresh_token=mock-refresh&expires_in=3600&token_type=bearer&type=recovery')
    expect(loc('#authTitle')).to_have_text('Choose a new password')
    loc('#password').fill('new-password')
    loc('#authSubmit').click()
    expect(loc('#authMessage')).to_contain_text('Password updated')
    assert {'signup','resend','recover','updated','logout'} <= set(seen)
    page.goto(base+'login.html#access_token=mock-token&refresh_token=mock-refresh&expires_in=3600&token_type=bearer&type=signup')
    page.wait_for_url(base+'index.html')
    ready()
    # Force refresh through the real SDK against the simulated token endpoint.
    page.evaluate('''() => {
        const key = Object.keys(localStorage).find(k => k.endsWith('-auth-token'));
        const session = JSON.parse(localStorage.getItem(key));
        session.expires_at = 1;
        localStorage.setItem(key, JSON.stringify(session));
    }''')
    count = seen.count('token')
    page.reload()
    ready()
    assert seen.count('token') > count
    page.evaluate('localStorage.clear()')
    page.reload()
    page.wait_for_url(base+'login.html?expired')
    expect(loc('#resend')).to_be_hidden()
    # A missing session without confirmation evidence should not promise an email.
    for signup_response in (user, session):
        loc('#switchAuth').click()
        loc('#email').fill(user['email'])
        loc('#password').fill('example-password')
        loc('#authSubmit').click()
        if signup_response is user:
            expect(loc('#authMessage')).to_contain_text('No session received')
            expect(loc('#resend')).to_be_hidden()
            continue
        page.wait_for_url(base+'index.html')
        ready()
        page.reload()
        ready()
    assert not errors, errors
    browser.close()
server.shutdown()
print('PASS simulated auth, database, export, validation and responsive layout')
