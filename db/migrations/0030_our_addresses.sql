-- 0030_our_addresses.sql
-- The short address of a shop (0007) can never be the first word of one of our own pages. There are more of them now: the
-- calendar file, a shop that we typed in, the picture of a shared link, a stopped roast.
alter table roastery drop constraint roastery_link_name_is_free;
alter table roastery add constraint roastery_link_name_is_free check (link_name not in (
      'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'calendar', 'careers', 'cart', 'checkout',
      'cities', 'city', 'claim', 'claims', 'coffee', 'coffees', 'contact', 'events', 'faq', 'files', 'gift',
      'gifts', 'guide', 'guides', 'hello', 'help', 'eightblocks', 'home', 'image', 'images', 'jobs', 'join',
      'learn', 'legal', 'login', 'mail', 'map', 'market', 'markets', 'new', 'news', 'offers', 'office',
      'order', 'orders', 'out', 'partners', 'pay', 'picture', 'pictures', 'points', 'prepared', 'press',
      'privacy', 'quiz', 'receipt', 'refunds', 'rewards', 'roast', 'roaster', 'roasters', 'roasts', 'robots',
      'search', 'security', 'settings', 'shipping', 'shop', 'signin', 'signup', 'sitemap', 'start', 'static',
      'status', 'stop', 'stopped', 'stories', 'subscribe', 'support', 'taste', 'team', 'terms', 'test',
      'today', 'track', 'welcome', 'wholesale', 'www'));
