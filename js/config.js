// ===== Site settings you fill in once =====
// Nothing here is secret: it ships to every visitor's browser.
window.WALL_CONFIG = {
  // Where companies reach you from the "For employers" page.
  // Leave empty until you have a public address (e.g. 'hello@yourdomain.co.il').
  contactEmail: '',

  // Profiles, CVs and chat (Supabase). Off until both values are filled in.
  // Supabase dashboard -> Project Settings -> API: "Project URL" and the "anon public" key.
  // The anon key is meant to be public; the database rules in supabase/schema.sql protect the data.
  supabaseUrl: '',
  supabaseAnonKey: '',

  // Ads. Off until you set enabled: true. Ads never appear inside the job list or on
  // job cards, and are always labelled "Sponsored". Three places exist:
  //   'home'        between "What's your profession?" and the reasons section
  //   'jobs-side'   under the filters on the Jobs page (desktop)
  //   'jobs-bottom' below the job results (all screens)
  // Preview the layout any time with ?ads=preview in the address.
  ads: {
    enabled: false,
    // 'direct': ads you sell yourself (below). 'adsense': Google AdSense.
    // AdSense uses cookies: before turning it on, add a cookie-consent banner and update the
    // privacy wording ("no cookies") on the site.
    provider: 'direct',
    direct: [
      // {
      //   sponsor: 'Example Bank',
      //   slots: ['home', 'jobs-side', 'jobs-bottom'],
      //   title: { en: 'A student account with no fees', he: 'חשבון סטודנט בלי עמלות' },
      //   text:  { en: 'Open it online in 5 minutes.',   he: 'פותחים אונליין ב-5 דקות.' },
      //   cta:   { en: 'Learn more',                     he: 'לפרטים' },
      //   url: 'https://example.com/students',
      //   image: '',                       // optional https image, about 600x300
      //   start: '2027-01-01', end: '2027-03-31',   // optional dates
      //   professions: [],                 // optional: only for these profession ids (e.g. ['software'])
      //   regions: []                      // optional: only for these areas (e.g. ['north'])
      // }
    ],
    adsense: { client: '', slots: { home: '', 'jobs-side': '', 'jobs-bottom': '' } }
  },

  // Visit and click counting. Off until you pick a provider and sign up there.
  // Both options below are cookie-free and don't track individuals.
  //
  //   Plausible (plausible.io, paid, EU-hosted):
  //     analytics: { provider: 'plausible', domain: 'yourdomain.co.il' }
  //
  //   Umami Cloud (umami.is, has a free tier):
  //     analytics: { provider: 'umami', websiteId: 'the-id-umami-gives-you' }
  //
  // In the provider's dashboard you'll then see page views plus these events:
  //   Apply        (props: company, role, level)  -> clicks to each company's site
  //   Save, Applied, Search, Employer contact
  // Umami chosen. Paste the Website ID from umami.is between the quotes; counting starts on the next deploy.
  analytics: { provider: 'umami', domain: '', websiteId: '' }
};
