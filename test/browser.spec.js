import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/#login');
  await page.getByLabel('Email address').fill(account+'@neighborhood.test');
  await page.getByLabel('Password',{exact:true}).fill('local-fixture-pass');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'All of Nabora',exact:true})).toBeVisible();
}
async function logout(page) {
  await page.goto('/#account');
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('heading',{name:'Where neighborhoods become neighbors.'})).toBeVisible();
}

test('mobile landing and resident request-to-reply-to-message flow',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Where neighborhoods become neighbors.'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({path:'test-results/landing-mobile.png',fullPage:true});
  await login(page,'ava');
  await page.screenshot({path:'test-results/feed-mobile.png',fullPage:true});
  await page.getByRole('link',{name:'Requests',exact:true}).click();
  await page.getByRole('link',{name:'Request a service'}).click();
  await page.getByLabel('Title').fill('Need help repairing porch steps');
  await page.getByLabel('Details').fill('A loose step needs repair. Any local recommendations?');
  await page.getByRole('button',{name:'Publish post'}).click();
  await expect(page.getByRole('heading',{name:'Need help repairing porch steps'})).toBeVisible();
  const post = new URL(page.url()).hash;
  await logout(page);
  await login(page,'luis');
  await page.goto('/'+post);
  await page.getByLabel('Your reply').fill('My local business is available for a conversation.');
  await page.getByLabel('Reply as').selectOption({label:'Juniper Home Repair'});
  await page.getByRole('button',{name:'Post reply'}).click();
  await expect(page.getByText('Business affiliation',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Message Ava M.'}).click();
  await page.getByLabel('Your message').fill('Would Saturday work for a look at the steps?');
  await page.getByRole('button',{name:'Send message'}).click();
  await expect(page.getByText('Would Saturday work for a look at the steps?')).toBeVisible();
  await logout(page);
  await login(page,'ava');
  await page.getByRole('link',{name:'Messages',exact:true}).click();
  await page.getByRole('link',{name:/Luis G\./}).click();
  await expect(page.getByText('Would Saturday work for a look at the steps?')).toBeVisible();
  await page.getByRole('button',{name:'Block messages'}).click();
  await expect(page.getByText('You blocked messages from this neighbor.')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});

test('desktop review submission, removal, independent appeal, and business vetting',async({page})=>{
  await page.setViewportSize({width:1440,height:980});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Where neighborhoods become neighbors.'})).toBeVisible();
  await page.screenshot({path:'test-results/landing-desktop.png',fullPage:true});
  await login(page,'jamal');
  await page.screenshot({path:'test-results/feed-desktop.png',fullPage:true});
  await page.getByRole('link',{name:'Businesses',exact:true}).click();
  await page.getByRole('link',{name:'Juniper Home Repair',exact:true}).click();
  await page.locator('select[name="rating"]').selectOption('4');
  await page.getByLabel('Your review').fill('I hired this fixture business and had a satisfactory experience. This entry is for testing.');
  await page.getByLabel('I am describing my own firsthand experience.').check();
  await page.getByLabel('Nobody paid me or offered me anything for this review, or for what it says.').check();
  await page.getByRole('button',{name:'Submit for review'}).click();
  await expect(page.getByText('Review sent for human moderation.')).toBeVisible();
  await expect(page.getByText('No published reviews yet.')).toBeVisible();
  await logout(page);
  await login(page,'rina');
  await page.getByRole('link',{name:'Moderation',exact:true}).click();
  await page.getByText('Record review decision').click();
  await page.getByRole('combobox',{name:'Decision',exact:true}).selectOption('removed');
  await page.getByRole('combobox',{name:'If removing: which rule it breaks'}).selectOption('off_topic');
  await page.getByLabel('Reason shown to the author').fill('Fixture removal so we can exercise the appeals path.');
  await page.getByRole('button',{name:'Save decision'}).click();
  await expect(page.getByText('Review decision recorded.')).toBeVisible();
  await logout(page);
  await login(page,'jamal');
  await page.goto('/#my-reviews');
  await page.getByText('Appeal decision',{exact:true}).click();
  await page.getByLabel('Why should an independent moderator reconsider?').fill('This is a test of the independent review appeal flow.');
  await page.getByRole('button',{name:'Submit appeal'}).click();
  await expect(page.getByText('Appeal pending',{exact:true})).toBeVisible();
  await logout(page);
  await login(page,'luis');
  await page.goto('/#manage');
  await page.getByText('Apply for vetting').click();
  await page.getByLabel('Legal business name').fill('Synthetic Juniper Home Repair');
  await page.getByLabel('Public business registration or directory reference').fill('Synthetic registration number');
  await page.getByLabel('Public contact reference').fill('Synthetic public phone');
  await page.getByLabel(/I pledge not to pay or reward anyone for reviews/).check();
  await page.getByRole('button',{name:'Send for vetting'}).click();
  await expect(page.getByText('Vetting application under review')).toBeVisible();
  await logout(page);
  await login(page,'devon');
  await page.goto('/#moderation');
  await page.getByRole('combobox',{name:'Decision',exact:true}).selectOption('restored');
  await page.getByLabel('Reason shown to the author').fill('Independent fixture reconsideration recorded.');
  await page.getByRole('button',{name:'Save appeal decision'}).click();
  await expect(page.getByText('Appeal decision recorded.')).toBeVisible();
  await page.getByText('Record vetting decision').click();
  await page.getByRole('combobox',{name:'Decision',exact:true}).selectOption('approved');
  await page.getByLabel('Independent identity evidence').fill('Synthetic registry identity check');
  await page.getByLabel('Independent control evidence').fill('Synthetic business contact check');
  await page.getByLabel('License and insurance check').fill('Synthetic credentials check');
  await page.getByLabel('I personally completed and documented these checks.').check();
  await page.getByLabel('Decision reason shown to the business').fill('Approval in the isolated fixture only.');
  await page.getByRole('button',{name:'Save vetting decision'}).click();
  await expect(page.getByText('Vetting decision recorded.')).toBeVisible();
  await page.getByRole('link',{name:'Businesses',exact:true}).click();
  await page.getByRole('link',{name:'Juniper Home Repair',exact:true}).click();
  await expect(page.getByText('I hired this fixture business', {exact:false})).toBeVisible();
  await expect(page.getByText('Vetted Business',{exact:true})).toHaveCount(0);
  await expect(page.getByText('4.0 · 1 review')).toBeVisible();
  expect(errors).toEqual([]);
});

test('photo listing, thanks, poll, RSVP, safety alert, search, and verify-then-delete address check',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'ava');
  await expect(page.getByRole('link',{name:/Water main break/}).first()).toBeVisible();
  await page.screenshot({path:'test-results/feed-alert-mobile.png',fullPage:true});
  const thanks = page.getByRole('button',{name:/thanks?$/}).first();
  await thanks.click();
  await expect(thanks).toHaveText('1 thank');
  await expect(thanks).toHaveAttribute('aria-pressed','true');

  await page.goto('/#new/sale');
  await page.getByLabel('Title').fill('Vintage desk lamp');
  await page.getByLabel('Price in dollars').fill('15');
  await page.getByLabel('Details').fill('Brass base and a green shade. Works well.');
  await page.getByLabel('Add a photo (optional)').setInputFiles({name:'lamp.png',mimeType:'image/png',buffer:Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64')});
  await page.getByRole('button',{name:'Publish post'}).click();
  await expect(page.getByRole('heading',{name:'Vintage desk lamp'})).toBeVisible();
  const picture = page.getByRole('img',{name:'Photo for Vintage desk lamp'});
  await expect(picture).toBeVisible();
  await expect.poll(()=>picture.evaluate((node)=>node.naturalWidth)).toBeGreaterThan(0);
  await page.goto('/#market');
  await expect(page.getByRole('link',{name:/\$15.*Vintage desk lamp/})).toBeVisible();
  await page.screenshot({path:'test-results/market-mobile.png',fullPage:true});

  await page.goto('/#feed/poll');
  await page.getByRole('link',{name:'Which night works for a block meetup?'}).click();
  await page.getByRole('button',{name:/Thursday/}).click();
  await expect(page.getByText('1 vote · You can change your vote')).toBeVisible();
  await page.goto('/#guide');
  await expect(page.locator('#guide-events')).toBeVisible();
  await page.getByRole('link',{name:/Saturday trail cleanup at Brookside/}).click();
  await page.getByRole('button',{name:'I’m going · 0'}).click();
  await expect(page.getByRole('button',{name:'You’re going · 1'})).toBeVisible();

  await page.goto('/#notifications');
  await expect(page.getByText('Safety alert in your neighborhood')).toBeVisible();
  await page.goto('/#search?q=lamp');
  await expect(page.getByRole('link',{name:'Vintage desk lamp',exact:true})).toBeVisible();

  await page.goto('/#account');
  await page.getByText('Verify my address').click();
  await page.getByLabel('Mailing address in your neighborhood').fill('12 Fixture Way, Cleveland OH 44109');
  await page.getByLabel('Use this address once to post my code, then delete it.').check();
  await page.getByRole('button',{name:'Send my postcard'}).click();
  await expect(page.getByText('Your postcard is being prepared.',{exact:false})).toBeVisible();
  await logout(page);
  await login(page,'rina');
  await page.goto('/#moderation');
  await expect(page.getByText('12 Fixture Way, Cleveland OH 44109')).toBeVisible();
  const code = await page.locator('code').first().innerText();
  await page.getByRole('button',{name:'Postcard mailed, erase address'}).click();
  await expect(page.getByText('Recorded. The address has been erased.')).toBeVisible();
  await expect(page.getByText('12 Fixture Way, Cleveland OH 44109')).toHaveCount(0);
  await logout(page);
  await login(page,'ava');
  await page.goto('/#account');
  await page.getByLabel('Postcard code').fill('ZZZZZZ');
  await page.getByRole('button',{name:'Confirm my address'}).click();
  await expect(page.getByText('That code does not match.',{exact:false})).toBeVisible();
  await page.getByLabel('Postcard code').fill(code);
  await page.getByRole('button',{name:'Confirm my address'}).click();
  await expect(page.getByText('Verified neighbor',{exact:true}).first()).toBeVisible();
  await page.screenshot({path:'test-results/account-verified-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});

test('a new post reaches every member, the feed opens on all of Nabora and remembers the view, and anyone can message the author',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'ava');
  await page.goto('/#new/discussion');
  await expect(page.getByText('Every Nabora member can see this post, in every neighborhood.')).toBeVisible();
  await expect(page.getByLabel('Who can see this')).toHaveCount(0);
  await page.getByLabel('Title').fill('Porch sale this Saturday');
  await page.getByLabel('Details').fill('Tools, books and a few chairs. Come say hello.');
  await page.getByRole('button',{name:'Publish post'}).click();
  await expect(page.getByText('Posted in Old Brooklyn · shared with all Nabora members')).toBeVisible();
  await logout(page);

  // Taylor lives in Parma and lands on all of Nabora.
  await login(page,'taylor');
  await expect(page.getByRole('link',{name:'Porch sale this Saturday'})).toBeVisible();
  await expect(page.getByText('Posts from every neighborhood on Nabora.')).toBeVisible();
  await page.screenshot({path:'test-results/all-feed-mobile.png',fullPage:true});
  await page.locator('.scope-bar').getByRole('link',{name:'Parma',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Your neighborhood',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Porch sale this Saturday'})).toHaveCount(0);
  await page.goto('/#feed');
  await expect(page.getByRole('heading',{name:'Your neighborhood',exact:true})).toBeVisible();
  await page.locator('.scope-bar').getByRole('link',{name:'Nearby',exact:true}).click();
  await expect(page.getByRole('link',{name:'Porch sale this Saturday'})).toBeVisible();
  await expect(page.getByText(/^Parma plus .*Old Brooklyn/)).toBeVisible();
  await page.locator('.scope-bar').getByRole('link',{name:'All of Nabora',exact:true}).click();
  await page.getByRole('link',{name:'Porch sale this Saturday'}).click();
  await page.getByLabel('Your reply').fill('We will stop by from Parma.');
  await page.getByRole('button',{name:'Post reply'}).click();
  await expect(page.getByText('We will stop by from Parma.')).toBeVisible();
  await page.getByRole('link',{name:'Message Ava M.'}).click();
  await page.getByLabel('Your message').fill('What time does it start?');
  await page.getByRole('button',{name:'Send message'}).click();
  await expect(page.getByText('What time does it start?')).toBeVisible();

  // Search finds members in any neighborhood, even ones who never posted.
  await page.goto('/#search');
  await page.getByLabel('Search Nabora').fill('devon');
  await page.getByRole('button',{name:'Search'}).click();
  const devon = page.getByRole('link',{name:/Devon W\./});
  await expect(devon).toContainText('Old Brooklyn');
  await devon.click();
  await expect(page.getByRole('link',{name:'Message Devon W.'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});

test('the built-in map opens on the member\'s neighborhood and describes any area that is tapped',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  const outside = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  page.on('request',(request)=>{ if (!request.url().startsWith('http://127.0.0.1:4173/') && !request.url().startsWith('data:')) outside.push(request.url()); });
  await login(page,'ava');
  await page.getByRole('link',{name:'Neighborhood map'}).click();
  await expect(page.locator('.map path.map-area')).toHaveCount(91);
  await expect(page.locator('#map-panel').getByRole('heading',{name:'Old Brooklyn'})).toBeVisible();
  await expect(page.locator('#map-panel').getByText('Your neighborhood',{exact:true})).toBeVisible();
  await expect(page.locator('.map path.map-area.near')).toHaveCount(6);
  await page.getByRole('button',{name:'Show the whole map'}).click();
  const spot = await page.locator('.map path[data-area="parma"]').boundingBox();
  await page.mouse.click(spot.x+spot.width/2,spot.y+spot.height/2);
  await expect(page.locator('#map-panel').getByRole('heading',{name:'Parma'})).toBeVisible();
  await expect(page.locator('#map-panel').getByText('Nearby',{exact:true})).toBeVisible();
  await expect(page.locator('#map-panel').getByText(/1 neighbor on Nabora/)).toBeVisible();
  for (let i = 0; i < 5; i++) await page.getByRole('button',{name:'Zoom in'}).click();
  await expect.poll(()=>page.locator('.map-street[d]').count()).toBeGreaterThan(0);
  await page.screenshot({path:'test-results/map-mobile.png'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('signed-out visitors see the map with live counts and an invitation for empty areas',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Find your neighborhood.'})).toBeVisible();
  await expect(page.locator('#map-total')).toHaveText(/^6 neighbors have joined across 2 neighborhoods and suburbs/);
  await expect(page.locator('.map path.map-area.level-3')).toHaveCount(1);
  await page.locator('.landing-map').scrollIntoViewIfNeeded();
  await page.getByRole('button',{name:'Zoom in'}).click();
  const ob = await page.locator('.map path[data-area="old-brooklyn"]').boundingBox();
  await page.mouse.click(ob.x+ob.width/2,ob.y+ob.height/2);
  await expect(page.locator('#map-panel')).toContainText(/neighbors have joined in Old Brooklyn/);
  await page.getByRole('button',{name:'Show the whole map'}).click();
  const far = await page.locator('.map path[data-area="solon"]').boundingBox();
  await page.mouse.click(far.x+far.width/2,far.y+far.height/2);
  await expect(page.locator('#map-panel')).toContainText('Nobody in Solon has joined yet. Be the first.');
  await page.screenshot({path:'test-results/landing-map-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});

test('an admin creates an invite link and admits a waiting account; a member deletes their account',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'rina');
  await page.getByRole('link',{name:'Account',exact:true}).click();
  await page.getByRole('link',{name:'People and invites'}).click();
  await expect(page.getByRole('heading',{name:'People and invites'})).toBeVisible();
  await expect(page.getByText('new@neighborhood.test')).toBeVisible();
  await page.getByLabel('Who is it for? (only you see this)').fill('Pearl Road block club');
  await page.getByLabel('Number of uses').fill('10');
  await page.getByRole('button',{name:'Create invite link'}).click();
  const link = await page.getByLabel('Invite link').inputValue();
  expect(link).toMatch(/\/#invite\/[A-Z0-9]{10}$/);
  await page.getByRole('button',{name:'Copy link'}).first().click();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(link);
  await expect(page.getByText('0 of 10 used',{exact:false})).toBeVisible();
  await page.locator('.admin-row',{hasText:'new@neighborhood.test'}).getByRole('button',{name:'Admit'}).click();
  await expect(page.getByText('Admitted. They can now choose a neighborhood.')).toBeVisible();
  // Admitted people leave the waiting list and show up as confirmed but not yet in a neighborhood.
  const admitted = page.locator('.admin-row',{hasText:'new@neighborhood.test'});
  await expect(admitted.getByRole('button',{name:'Admit'})).toHaveCount(0);
  await expect(admitted).toContainText('never signed in');
  const devon = page.locator('#team .admin-row',{hasText:'Devon W.'});
  await expect(devon).toContainText('Moderator');
  await expect(devon.getByRole('button',{name:'Invite to be an admin'})).toBeVisible();
  await page.screenshot({path:'test-results/admin-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await logout(page);

  await page.goto('/'+new URL(link).hash);
  await expect(page.getByText('You’ve been invited.',{exact:false})).toBeVisible();
  await page.getByLabel('Email address').fill('taylor@neighborhood.test');
  await page.getByLabel('Password',{exact:true}).fill('local-fixture-pass');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'All of Nabora',exact:true})).toBeVisible();
  await page.goto('/#account');
  await expect(page.getByRole('button',{name:'Turn off email notices'})).toBeVisible();
  await page.getByRole('button',{name:'Turn off email notices'}).click();
  await expect(page.getByRole('button',{name:'Turn on email notices'})).toBeVisible();
  await page.getByText('Delete my account',{exact:true}).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button',{name:'Delete my account permanently'}).click();
  await expect(page.getByRole('heading',{name:'Where neighborhoods become neighbors.'})).toBeVisible();
  await page.goto('/#login');
  await page.getByLabel('Email address').fill('taylor@neighborhood.test');
  await page.getByLabel('Password',{exact:true}).fill('local-fixture-pass');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a host shows a check-in QR code that verifies a resident, and two neighbors vouch someone in',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'rina');
  await page.goto('/#account');
  await page.getByRole('link',{name:'Run a check-in'}).click();
  await page.getByLabel('Meeting name').fill('Old Brooklyn CDC monthly meeting');
  await page.locator('form[data-action="create_checkin"] select[name="area"]').selectOption({label:'Old Brooklyn'});
  await page.getByRole('button',{name:'Start check-in'}).click();
  await expect(page.getByRole('heading',{name:'Old Brooklyn CDC monthly meeting'})).toBeVisible();
  await expect(page.locator('#qr-root svg path')).toHaveCount(1);
  const code = (await page.locator('.checkin-code strong').textContent()).split('#checkin/')[1];
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  await page.screenshot({path:'test-results/checkin-host-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);

  // The host checks themself in from the code, the way a phone camera would open it.
  await page.goto('/#checkin/'+code);
  await page.getByRole('button',{name:'Check in and verify me'}).click();
  await expect(page.getByText('You’re checked in and verified. Welcome!')).toBeVisible();
  await expect(page.getByText('at an in-person check-in',{exact:false})).toBeVisible();
  await expect(page.locator('.account-panel .chip.founding')).toContainText(/Founding Neighbor #\d+/);
  await page.goto('/#feed');
  await expect(page.locator('.founding-card')).toContainText('You’re Founding Neighbor #');
  await page.goto('/#admin');
  await expect(page.getByRole('heading',{name:'Who can approve businesses'})).toBeVisible();
  await expect(page.getByText('You’re the platform owner',{exact:false})).toBeVisible();
  await page.screenshot({path:'test-results/admin-owner-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.goBack();
  await page.goto('/#host');
  await page.getByRole('link',{name:/Old Brooklyn CDC monthly meeting/}).click();
  await expect(page.locator('.admin-row',{hasText:'Rina P.'})).toContainText('verified here');

  // Rina and Ava (verified by postcard earlier) vouch for Luis.
  await page.goto('/#search?q=Luis');
  await page.locator('a.thread-row',{hasText:'Luis G.'}).click();
  const luis = new URL(page.url()).hash.split('/')[1];
  await page.goto('/#neighbor/'+luis);
  await page.getByLabel('I know this person and that they live in Old Brooklyn.').check();
  await page.getByRole('button',{name:'Vouch for Luis G.'}).click();
  await expect(page.getByText('One more verified neighbor will verify them.',{exact:false})).toBeVisible();
  await expect(page.getByText('1 of 2 vouches so far',{exact:false})).toBeVisible();
  await logout(page);
  await login(page,'ava');
  await page.goto('/#neighbor/'+luis);
  await page.getByLabel('I know this person and that they live in Old Brooklyn.').check();
  await page.getByRole('button',{name:'Vouch for Luis G.'}).click();
  await expect(page.getByText('That was the second vouch',{exact:false})).toBeVisible();
  await expect(page.getByText('Verified neighbor ·',{exact:false})).toBeVisible();
  expect(errors).toEqual([]);
});

test('an admin pins a post and neighbors see it at the top of their feed',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await login(page,'rina');
  await page.locator('#feed-results').getByRole('link',{name:'What are you growing this season?'}).click();
  await page.getByText('Pin to the top of Old Brooklyn').click();
  await page.getByLabel('How long').selectOption('7');
  await page.getByRole('button',{name:'Pin post'}).click();
  await expect(page.getByText('Post pinned to the top of the feed.')).toBeVisible();
  await expect(page.getByText(/Pinned to the top of Old Brooklyn until/)).toBeVisible();
  await logout(page);

  await login(page,'ava');
  const pinned = page.locator('section.pinned');
  await expect(pinned.getByRole('link',{name:'What are you growing this season?'})).toBeVisible();
  await expect(page.locator('#feed-results').getByRole('link',{name:'What are you growing this season?'})).toHaveCount(0);
  await page.screenshot({path:'test-results/pinned-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.locator('#feed-results .feed-card').first().locator('h2 a').click();
  await expect(page.getByText('Pin to the top of')).toHaveCount(0);
  await logout(page);

  await login(page,'rina');
  await page.goto('/#admin');
  await page.locator('.admin-row',{hasText:'What are you growing this season?'}).getByRole('button',{name:'Unpin'}).click();
  await expect(page.getByText('Post unpinned.')).toBeVisible();
  await page.goto('/#feed');
  await expect(page.locator('section.pinned')).toHaveCount(0);
});

test('neighbors open their neighborhood guide from the feed and admins correct a listing',async({page})=>{
  const errors = [];
  page.on('pageerror',(error)=>errors.push(error.message));
  await page.setViewportSize({width:390,height:844});
  await login(page,'ava');
  await page.locator('.feed-top').getByRole('link',{name:'Guide'}).click();
  await expect(page.getByRole('heading',{name:'Old Brooklyn',level:1})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Ward 4 · Council Member Kris Harsh'})).toBeVisible();
  await expect(page.locator('#guide-places')).toContainText('South Brooklyn branch');
  await expect(page.locator('#guide-help .guide-item').first()).toBeVisible();
  await expect(page.getByText('Add a listing to')).toHaveCount(0);
  await page.getByRole('button',{name:'Help & services'}).click();
  await page.screenshot({path:'test-results/guide-mobile.png',fullPage:false});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.getByLabel('See another neighborhood').selectOption('tremont');
  await page.getByRole('button',{name:'Open guide'}).click();
  await expect(page.getByRole('heading',{name:'Tremont',level:1})).toBeVisible();
  await logout(page);

  await login(page,'rina');
  await page.goto('/#guide');
  await page.getByText('Add a listing to Old Brooklyn').click();
  const add = page.locator('.guide-add');
  await add.getByLabel('Section').selectOption('groups');
  await add.getByLabel('Name').fill('Pearl Road Block Club');
  await add.getByLabel('Details').fill('Meets the first Tuesday of the month.');
  await add.getByRole('button',{name:'Add to guide'}).click();
  await expect(page.getByText('Guide updated.')).toBeVisible();
  const club = page.locator('.guide-item',{hasText:'Pearl Road Block Club'});
  await club.getByText('Edit').click();
  await club.getByRole('button',{name:'Remove from guide'}).click();
  await expect(page.getByText('Removed from the guide.')).toBeVisible();
  await expect(page.locator('.guide-item',{hasText:'Pearl Road Block Club'})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the landing page tells the Nabora story and fits a phone',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const story = page.locator('section.story');
  await expect(story.getByRole('heading',{name:'Built in Cleveland, one block at a time.'})).toBeVisible();
  await expect(story).toContainText('Who knows and recommends who');
  await story.scrollIntoViewIfNeeded();
  await story.screenshot({path:'test-results/story-mobile.png'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

test('neighbors browse events across the city and new events are shared citywide by default',async({page})=>{
  const errors = [];
  page.on('pageerror',(error)=>errors.push(error.message));
  await page.setViewportSize({width:390,height:844});
  await login(page,'ava');
  await page.goto('/#new/event');
  await expect(page.getByLabel('Also list it on Nabora’s public events page')).toBeChecked();
  await page.getByLabel('Title').fill('Pearl Road holiday market');
  const starts = new Date(Date.now()+3*86400000); starts.setHours(17,0,0,0);
  const local = new Date(starts.getTime()-starts.getTimezoneOffset()*60000).toISOString().slice(0,16);
  await page.getByLabel('Starts').fill(local);
  await page.getByLabel('Where').fill('Pearl Road');
  await page.getByLabel('Category').selectOption('food');
  await page.getByLabel('Details').fill('Local makers, hot cocoa and carols on Pearl Road.');
  await page.getByRole('button',{name:'Publish post'}).click();
  await expect(page.getByText(/shared with everyone, including the public/)).toBeVisible();
  await page.getByRole('link',{name:'Account'}).click();
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('heading',{name:'Where neighborhoods become neighbors.'})).toBeVisible();

  // Cross-community visibility is covered in test/citywide.test.js; here a neighbor browses the page itself.
  await login(page,'jamal');
  await page.locator('.feed-top').getByRole('link',{name:'Guide & events'}).click();
  await page.locator('#guide-events').getByRole('link',{name:'See all events'}).click();
  await expect(page.getByRole('heading',{name:'Events across the city'})).toBeVisible();
  const market = page.locator('.event-row',{hasText:'Pearl Road holiday market'});
  await expect(market).toContainText('Old Brooklyn');
  await expect(page.locator('.event-day h2').first()).toBeVisible();
  await page.screenshot({path:'test-results/events-mobile.png',fullPage:false});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.locator('.events-filters select[name="area"]').selectOption('old-brooklyn');
  await page.locator('.events-filters select[name="miles"]').selectOption('5');
  await page.getByRole('button',{name:'Search'}).click();
  await expect(page).toHaveURL(/area=old-brooklyn/);
  await expect(page).toHaveURL(/miles=5/);
  await page.getByRole('link',{name:'Next 7 days'}).click();
  await expect(page).toHaveURL(/when=week/);
  await expect(market).toBeVisible();
  await page.locator('.events-filters').getByRole('link',{name:/^Food & markets/}).click();
  await expect(page).toHaveURL(/cat=food/);
  await expect(market).toBeVisible();
  await page.locator('.events-filters').getByRole('link',{name:/^All categories/}).click();
  await expect(page).not.toHaveURL(/cat=/);
  await expect(market).toBeVisible();
  await market.click();
  await expect(page.getByRole('heading',{name:'Pearl Road holiday market',level:1})).toBeVisible();
  expect(errors).toEqual([]);
});

test('signed-out visitors browse citywide events at /events, without poster names',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await login(page,'ava');
  await page.goto('/#new/event');
  await page.getByLabel('Title').fill('Public holiday market');
  const starts = new Date(Date.now()+2*86400000); starts.setHours(15,0,0,0);
  await page.getByLabel('Starts').fill(new Date(starts.getTime()-starts.getTimezoneOffset()*60000).toISOString().slice(0,16));
  await page.getByLabel('Where').fill('Pearl Road');
  await page.getByLabel('Category').selectOption('food');
  await page.getByLabel('Details').fill('Local makers and cocoa, open to everyone.');
  await page.getByRole('button',{name:'Publish post'}).click();
  await expect(page.getByText(/shared with everyone, including the public/)).toBeVisible();
  await page.getByRole('link',{name:'Account'}).click();
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('heading',{name:'Where neighborhoods become neighbors.'})).toBeVisible();

  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Events',exact:true}).click();
  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole('heading',{name:'Things to do in Cleveland',level:1})).toBeVisible();
  const event = page.locator('article.event',{hasText:'Public holiday market'});
  await expect(event).toContainText('Old Brooklyn');
  await expect(page.locator('article.event',{hasText:'Saturday trail cleanup at Brookside'})).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Ava');
  await page.screenshot({path:'test-results/public-events-mobile.png',fullPage:false});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('link',{name:'Next 7 days'}).click();
  await expect(page).toHaveURL(/when=week/);
  await expect(page.getByRole('heading',{name:'Things to do in Cleveland this week'})).toBeVisible();
  await page.goto('/#events');
  await expect(page).toHaveURL(/\/events$/);
  await event.getByRole('link',{name:'Join Nabora to RSVP'}).click();
  await expect(page).toHaveURL(/#signup$/);
  await expect(page.locator('.auth-card')).toBeVisible();
});

test('a grower claims their market in the guide, an admin approves it, and the update shows on the public food page',async({page})=>{
  const errors = [];
  page.on('pageerror',(error)=>errors.push(error.message));
  await page.setViewportSize({width:390,height:844});
  await login(page,'ava');
  await page.goto('/#guide');
  await page.getByRole('button',{name:'Local food'}).click();
  const market = page.locator('.food-item',{hasText:'Ziggy’s Produce and Farm'});
  await expect(market).toContainText('SNAP/EBT');
  await market.getByText('Is this yours? Claim it').click();
  await market.getByLabel(/How are you connected/).fill('I run the produce stand. Our shop phone is listed on Google.');
  await market.getByRole('button',{name:'Send claim'}).click();
  await expect(page.getByText(/Claim sent/)).toBeVisible();
  await expect(page.locator('.food-item',{hasText:'Ziggy’s Produce and Farm'})).toContainText('waiting for review');
  await page.screenshot({path:'test-results/guide-food-mobile.png',fullPage:false});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await logout(page);

  await login(page,'rina');
  await page.goto('/#admin');
  const claim = page.locator('.admin-row',{hasText:'Ziggy’s Produce and Farm'});
  await expect(claim).toContainText('I run the produce stand');
  await claim.getByRole('button',{name:'Approve'}).click();
  await expect(page.getByText('Claim decision recorded.')).toBeVisible();
  await logout(page);

  await login(page,'ava');
  await page.goto('/#guide');
  const mine = page.locator('.food-item',{hasText:'Ziggy’s Produce and Farm'});
  await expect(mine).toContainText('You manage this');
  await mine.getByText('Update this listing').click();
  await mine.getByLabel(/What’s fresh now/).fill('Honeycrisp apples and pumpkins in this week.');
  await mine.getByRole('button',{name:'Save listing'}).click();
  await expect(page.getByText(/Listing updated/)).toBeVisible();
  await logout(page);

  await page.goto('/food?area=old-brooklyn');
  await expect(page.getByRole('heading',{name:'Local food in Old Brooklyn',level:1})).toBeVisible();
  const listing = page.locator('article.listing',{hasText:'Ziggy’s Produce and Farm'});
  await expect(listing).toContainText('Honeycrisp apples and pumpkins in this week.');
  await expect(listing).toContainText('Updated by the grower');
  await expect(page.locator('main')).not.toContainText('Ava');
  await page.screenshot({path:'test-results/public-food-mobile.png',fullPage:false});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.goto('/food');
  await page.getByRole('link',{name:/^Community gardens/}).click();
  await expect(page).toHaveURL(/kind=garden/);
  await expect(page.getByRole('heading',{name:/^Community gardens in Cleveland/,level:1})).toBeVisible();
  await page.getByLabel('Takes SNAP/EBT').check();
  await page.getByRole('button',{name:'Show'}).click();
  await expect(page).toHaveURL(/snap=1/);
  expect(errors).toEqual([]);
});

test('neighbors are offered notifications once on the feed, and can manage them on their account page',async({page,context})=>{
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'luis');
  const nudge = page.locator('.push-nudge');
  await expect(nudge.getByRole('heading',{name:'Know when neighbors reply'})).toBeVisible();
  await nudge.getByRole('button',{name:'Not now'}).click();
  await expect(nudge).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading',{name:'All of Nabora',exact:true})).toBeVisible();
  await expect(page.locator('.push-nudge')).toHaveCount(0);

  await page.goto('/#account');
  const panel = page.locator('#push-panel');
  await expect(panel.getByRole('heading',{name:'Notifications'})).toBeVisible();
  await expect(panel).toContainText('Message text is never shown');
  await context.grantPermissions(['notifications']);
  await panel.getByRole('button',{name:'Turn on notifications'}).click();
  // Headless browsers may have no push service; either way the page explains what happened and stays usable.
  await expect(page.locator('#notice')).toContainText(/Notifications are on|couldn’t be turned on/);
  const sw = await page.request.get('/sw.js');
  expect(sw.ok()).toBe(true);
  expect(await page.request.get('/offline.html').then((r)=>r.text())).toContain('You’re offline');
  expect(errors).toEqual([]);
});

test('an admin prints a flyer whose QR link lets a new neighbor in, and an author makes a share card for a post',async({page})=>{
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'rina');
  await page.goto('/#account');
  await page.getByRole('link',{name:'Print flyers'}).click();
  await page.getByRole('combobox',{name:'Neighborhood'}).selectOption('old-brooklyn');
  await page.getByLabel('Where will you post it?').fill('South Brooklyn library');
  await page.getByRole('button',{name:'Make flyer'}).click();
  await expect(page.getByRole('heading',{name:'Flyer for South Brooklyn library'})).toBeVisible();
  await expect(page.locator('.flyer-card')).toHaveCount(2);
  await expect(page.locator('.flyer-card svg[aria-label="QR code that opens Nabora sign-up"]')).toHaveCount(2);
  await expect(page.locator('.flyer-card').first()).toContainText('Meet your neighbors in Old Brooklyn.');
  const short = await page.locator('.qr-slot').first().getAttribute('data-link');
  expect(short).toMatch(/\/j\/[A-Z2-9]{10}$/);
  await page.getByRole('link',{name:'Quarter page · 4 per sheet'}).click();
  await expect(page.locator('.flyer-sheet.quarter .flyer-card')).toHaveCount(4);
  await page.emulateMedia({media:'print'});
  await page.screenshot({path:'test-results/flyer-quarter-print.png',fullPage:true});
  await expect(page.locator('.app-header')).toBeHidden();
  await page.emulateMedia({media:'screen'});

  await page.goto('/#admin');
  await expect(page.locator('.admin-row',{hasText:'South Brooklyn library'})).toContainText('0 joined · Old Brooklyn · by Rina P.');

  // A post Rina wrote gets a share card; it downloads where the browser can't share files.
  await page.goto('/#feed');
  await page.getByRole('link',{name:'Oak bookshelf, five shelves'}).first().click();
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'Share card'}).click();
  expect((await download).suggestedFilename()).toBe('nabora-oak-bookshelf-five-shelves.png');

  await logout(page);
  await page.goto(short.replace(/^https?:\/\/[^/]+/,''));
  await expect(page.getByText('You’ve been invited.',{exact:false})).toBeVisible();
  expect(errors).toEqual([]);
});

test('a neighbor turns the weekly digest off and back on from their account page',async({page})=>{
  await login(page,'jamal');
  await page.goto('/#account');
  await expect(page.getByText('Every Thursday evening you get',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Turn off the weekly digest'}).click();
  await expect(page.getByText('The weekly digest is off.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Turn off email notices'})).toBeVisible();
  await page.getByRole('button',{name:'Turn on the weekly digest'}).click();
  await expect(page.getByRole('button',{name:'Turn off the weekly digest'})).toBeVisible();
});

test('signed-out visitors find holiday tree lots and farms at /trees, and it fits a phone',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/trees');
  await expect(page.getByRole('heading',{name:'Where to get a Christmas tree in Cleveland'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Sugar Pines Farm'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Join free and share it'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({path:'test-results/trees-mobile.png',fullPage:true});
});

test('reviews show their disclosed connection and the full rating breakdown, the badge says it is a paid check, and /trust explains it all',async({page})=>{
  await login(page,'ava');
  await page.getByRole('link',{name:'Businesses',exact:true}).click();
  await page.getByRole('link',{name:'Juniper Home Repair',exact:true}).click();
  await page.locator('select[name="rating"]').selectOption('2');
  await page.getByLabel('Your review').fill('Slow to show up, but the fence repair held through the winter. Testing only.');
  await page.getByRole('combobox',{name:'Your connection to this business'}).selectOption('friend');
  await page.getByLabel('I am describing my own firsthand experience.').check();
  await page.getByRole('button',{name:'Submit for review'}).click();
  await expect(page.getByText(/Confirm that nobody paid you/)).toHaveCount(0);
  await expect(page.locator('form[data-action="submit_review"] input[name="no_incentive"]:invalid')).toHaveCount(1);
  await page.getByLabel('Nobody paid me or offered me anything for this review, or for what it says.').check();
  await page.getByRole('button',{name:'Submit for review'}).click();
  await expect(page.getByText('Review sent for human moderation.')).toBeVisible();
  await logout(page);

  await login(page,'rina');
  await page.goto('/#moderation');
  const card = page.locator('article',{hasText:'Slow to show up'});
  await card.getByText('Record review decision').click();
  await card.getByRole('combobox',{name:'Decision',exact:true}).selectOption('removed');
  await card.getByLabel('Reason shown to the author').fill('Trying to remove an honest low review.');
  await card.getByRole('button',{name:'Save decision'}).click();
  await expect(card.getByText('Reviews are never removed for being negative.',{exact:false})).toBeVisible();
  await card.getByRole('combobox',{name:'Decision',exact:true}).selectOption('published');
  await card.getByLabel('Reason shown to the author').fill('Honest firsthand review with the connection disclosed.');
  await card.getByRole('button',{name:'Save decision'}).click();
  await expect(page.getByText('Review decision recorded.')).toBeVisible();

  await page.getByRole('link',{name:'Businesses',exact:true}).click();
  await page.getByRole('link',{name:'Juniper Home Repair',exact:true}).click();
  await expect(page.getByText('Friend of owner or staff')).toBeVisible();
  await expect(page.getByLabel('Rating breakdown')).toBeVisible();
  await expect(page.getByText('Reviews are never removed for being negative',{exact:false})).toBeVisible();

  await page.goto('/trust');
  await expect(page.getByRole('heading',{name:'We never remove a review for being negative'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'What the Vetted Business badge means'})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

test('an admin sees who still has to confirm or choose a neighborhood, and the member roster with emails and neighborhoods',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await login(page,'rina');
  await page.goto('/#admin');
  await expect(page.getByRole('heading',{name:/Confirmed, haven’t chosen a neighborhood/})).toBeVisible();
  await expect(page.getByRole('heading',{name:/Haven’t confirmed their email/})).toBeVisible();
  await page.getByRole('link',{name:'Member roster'}).click();
  await expect(page.getByRole('heading',{name:'Member roster'})).toBeVisible();
  const row = page.locator('#roster-table tr',{hasText:'Ava M.'});
  await expect(row).toContainText('ava@neighborhood.test');
  await expect(row).toContainText('Old Brooklyn');
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download CSV'}).click();
  expect((await download).suggestedFilename()).toMatch(/^nabora-members-\d{4}-\d{2}-\d{2}\.csv$/);
  await page.screenshot({path:'test-results/roster.png',fullPage:true});
  await logout(page);
  await login(page,'ava');
  await page.goto('/#roster');
  await expect(page.getByText('Only admins can see the member roster.')).toBeVisible();
});

test('an admin invites a moderator who accepts, messages a member as the team, and collects answers to a question',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await login(page,'rina');
  await page.goto('/#admin');
  await page.locator('#team .admin-row',{hasText:'Luis G.'}).getByRole('button',{name:'Invite as moderator'}).click();
  await expect(page.getByText('Invitation sent.',{exact:false})).toBeVisible();
  await expect(page.locator('#team .admin-row',{hasText:'Luis G.'})).toContainText('Invited as Moderator');

  await page.getByRole('combobox',{name:'Who to ask'}).selectOption('all');
  await page.getByLabel('Your question').fill('What would make you post on Nabora more often?');
  await page.getByRole('button',{name:'Send question'}).click();
  await expect(page.getByRole('heading',{name:'What would make you post on Nabora more often?'})).toBeVisible();

  await page.goto('/#roster');
  await page.locator('#roster-table tr',{hasText:'Jamal R.'}).getByRole('link',{name:'Message'}).click();
  await expect(page.getByRole('heading',{name:'Message Jamal R.'})).toBeVisible();
  await page.getByLabel('Your message').fill('Thanks for posting the trail cleanup! Want to help moderate?');
  await page.getByRole('button',{name:'Send message'}).click();
  await expect(page).toHaveURL(/#thread\//);
  await expect(page.getByText('From the Nabora team').first()).toBeVisible();
  await logout(page);

  await login(page,'luis');
  await expect(page.getByRole('heading',{name:'Rina P. invited you to be a moderator'})).toBeVisible();
  await page.getByRole('button',{name:'Accept'}).click();
  await expect(page.getByText('Welcome to the team.',{exact:false})).toBeVisible();
  await expect(page.getByRole('link',{name:'Moderation',exact:true})).toBeVisible();
  await logout(page);

  await login(page,'jamal');
  const prompt = page.locator('.team-prompt',{hasText:'What would make you post on Nabora more often?'});
  await prompt.getByLabel('Your answer').fill('Faster replies from neighbors.');
  await prompt.getByRole('button',{name:'Send answer'}).click();
  await expect(page.getByText('Thanks! Your answer went to the Nabora team.')).toBeVisible();
  await expect(page.locator('.team-prompt',{hasText:'What would make you post on Nabora more often?'})).toHaveCount(0);
  await logout(page);

  await login(page,'rina');
  await page.goto('/#admin');
  await page.getByRole('link',{name:/What would make you post on Nabora more often\?/}).click();
  await expect(page.getByText('Faster replies from neighbors.')).toBeVisible();
  await expect(page.getByText('Jamal R.',{exact:true})).toBeVisible();
  await page.screenshot({path:'test-results/team-question.png',fullPage:true});
});

test('a member sends feedback from their account page and an admin reads it, replies and marks it handled',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors = [];
  page.on('pageerror',(e)=>errors.push(e.message));
  await login(page,'jamal');
  await page.goto('/#map');
  await page.goto('/#account');
  const panel = page.locator('#feedback-panel');
  await panel.getByLabel('What is it about?').selectOption('bug');
  await panel.getByLabel('Your message').fill('The map takes a long time to load on my phone.');
  await panel.getByRole('button',{name:'Send feedback'}).click();
  await expect(page.getByText('Thanks! Your feedback went to the Nabora team.')).toBeVisible();
  await expect(panel.getByLabel('Your message')).toHaveValue('');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await logout(page);

  await login(page,'rina');
  await page.goto('/#admin');
  await page.getByRole('link',{name:/Feedback \(\d+ new\)/}).click();
  const item = page.locator('.feedback-item',{hasText:'The map takes a long time to load on my phone.'});
  await expect(item).toContainText('Something isn’t working');
  await expect(item).toContainText('Jamal R.');
  await expect(item).toContainText('From #map');
  await page.screenshot({path:'test-results/feedback-admin.png',fullPage:true});
  await item.getByRole('button',{name:'Mark handled'}).click();
  await expect(item).toContainText('Handled by Rina P.');
  await item.getByRole('link',{name:'Reply privately'}).click();
  await expect(page.getByRole('heading',{name:'Message Jamal R.'})).toBeVisible();
  expect(errors).toEqual([]);
});
