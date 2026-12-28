"""Totals per country from two visits to the same list of websites.

    python3 analyse.py sites.csv visit1 visit2 > results.csv

visit1 and visit2 are folders written by crawl.cjs. Something counts only when both visits show it.
Python 3.9 or later, no packages. It prints totals only, never the name of a website.
"""
import csv, json, os, re, statistics, sys

COUNTRIES = ('it', 'es', 'nl', 'de', 'fr')

# Cookies that hold an identifier, that their owner documents, and that stay for at least a day.
ADVERTISING = {
    'Google Ads': r'_gcl_au|IDE',
    'Meta': r'_fbp',
    'Adobe advertising': r'demdex|everest_g_v2',
    'Microsoft Advertising': r'MUID|_uetvid|_uetsid',
    'Criteo': r'cto_bundle',
    'X': r'personalization_id|guest_id_ads',
    'Xandr': r'uuid2',
}
ANALYTICS = {
    'Google Analytics': r'_ga|_ga_[A-Z0-9]+|_gid|FPID',
    'Microsoft Clarity': r'_clck',
    'Hotjar': r'_hjSessionUser_.+',
    'Chartbeat': r'_cb',
    'Mapp': r'wteid_.+|wt3_eid',
    'Quantcast': r'__qca',
    'Amplitude': r'AMP_[0-9a-f]+',
    'Segment': r'ajs_anonymous_id',
    'Parse.ly': r'_parsely_visitor',
}
# Tools on the French regulator's list (as archived in December 2024) of audience measurement that can be set up
# to run without consent. Counted apart: from outside we cannot see how a site has set them up.
MEASUREMENT = {
    'Adobe Analytics': r'AMCV_.+|s_ecid|kndctr_.+_identity|s_vi.*',
    'Contentsquare': r'_cs_id',
    'Piano': r'_pcid|atuserid|atidvisitor|pa_vid',
    'Matomo or Piwik PRO': r'_pk_id\..+',
    'Marfeel': r'compass_uid',
    'Wysistat': r'Wysistat',
}
# Advertising and analytics companies, by the domains the browser contacted. Left out: tag containers, consent tools,
# fonts, security, performance monitoring, A/B testing, content delivery and the tools in MEASUREMENT.
COMPANIES = {
    'Google': 'doubleclick.net googlesyndication.com google-analytics.com analytics.google.com googleadservices.com adservice.google.com',
    'Amazon Ads': 'amazon-adsystem.com', 'Microsoft': 'bat.bing.com bat.bing.net clarity.ms',
    'Adobe advertising': 'demdex.net everesttech.net', 'Criteo': 'criteo.com criteo.net',
    'LinkedIn': 'px.ads.linkedin.com snap.licdn.com', 'X': 'ads-twitter.com analytics.twitter.com',
    'TikTok': 'analytics.tiktok.com', 'Pinterest': 'ct.pinterest.com', 'OpenAI ads': 'bzr.openai.com bzrcdn.openai.com',
    'Xandr': 'adnxs.com', 'The Trade Desk': 'adsrvr.org', 'Magnite': 'rubiconproject.com', 'PubMatic': 'pubmatic.com',
    'OpenX': 'openx.net openxcdn.net', 'Index Exchange': 'casalemedia.com indexww.com', 'TripleLift': '3lift.com',
    'ID5': 'id5-sync.com id5-tech.io', 'Lotame': 'crwdcntrl.net', 'Permutive': 'permutive.app permutive.com',
    'Cxense': 'cxense.com', 'Zeotap': 'zeotap.com', 'Adform': 'adform.net', 'Taboola': 'taboola.com',
    'Outbrain': 'outbrain.com outbrainimg.com', 'Teads': 'teads.tv', 'RTB House': 'creativecdn.com rtbhouse.com',
    'Connatix': 'connatix.com', 'Digiteka': 'digiteka.com', 'Aniview': 'aniview.com avplayer.com',
    'Equativ': 'smartadserver.com', 'Richaudience': 'richaudience.com', 'Smilewanted': 'smilewanted.com',
    'Seedtag': 'seedtag.com', 'BidSwitch': 'bidswitch.net', 'Amobee': 'turn.com', 'Ogury': 'presage.io',
    'Opti Digital': 'optidigital.com opti-digital.com', 'OneTag': 'onetag-sys.com', 'Adyoulike': 'omnitagjs.com',
    'AdMan Media': 'admanmedia.com', 'Blis': 'blismedia.com', 'Hubvisor': 'hubvisor.io', 'Pubstack': 'pbstck.com',
    'Relevant Digital': 'relevant-digital.com', 'Opt Out Advertising': 'optoutadvertising.com',
    'Integral Ad Science': 'adsafeprotected.com', 'Epsilon': 'fastclick.net', 'TradeDoubler': 'tradedoubler.com',
    'Quantcast': 'quantserve.com quantcount.com', 'WPP Media': 'mookie1.com', 'Metricool': 'metricool.com',
    'Chartbeat': 'chartbeat.com chartbeat.net', 'Comscore': 'scorecardresearch.com',
    'Hotjar': 'hotjar.com', 'Amplitude': 'amplitude.com', 'Segment': 'segment.com',
    'Mapp': 'wt-eu02.net wt-safetag.com webtrekk.net wbtrk.net mateti.net',
    'Nielsen': 'imrworldwide.com nmrodam.com', 'GfK': 'sensic.net', 'Kantar': '2cnt.net',
    'BlueConic': 'blueconic.net', 'Optimove': 'optimove.net', 'Siteimprove': 'siteimproveanalytics.com siteimproveanalytics.io',
}
HOST_TO_COMPANY = {host: name for name, hosts in COMPANIES.items() for host in hosts.split()}


def company(host, path):
    parts = host.split('.')
    for i in range(len(parts) - 1):
        name = HOST_TO_COMPANY.get('.'.join(parts[i:]))
        if name:
            return name
    # Meta also serves a login button and page plug-ins: count only its advertising pixel.
    pixel_script = host == 'connect.facebook.net' and ('fbevents' in path or path.startswith('/signals/'))
    if pixel_script or (host == 'www.facebook.com' and path.startswith('/tr')):
        return 'Meta'
    return None


def owners(cookies, table):
    """Cookies are [name, domain, days]. A cookie that ends with the visit does not count."""
    return {name for name, pattern in table.items() for c in cookies if c[2] >= 1 and re.fullmatch(pattern, c[0])}


def read(folder, domain):
    """One visit, or None when the page did not open or the site refused it."""
    try:
        with open(os.path.join(folder, domain + '.json')) as f:
            visit = json.load(f)
    except FileNotFoundError:
        return None
    if 'error' in visit or 'chars' not in visit or str(visit.get('status')) not in ('200', '202', 'slow'):
        return None
    hits = [r for r in visit['reqs'] if '/g/collect' in r[1]]  # to Google, or to a relay on the site's own domain
    states = {r[4].split('|')[0] for r in hits}  # G1 + ads + analytics, 1 granted, 0 denied
    return {
        'host': re.sub(r'^https?://(www\.)?', '', visit['url']).split('/')[0],
        'advertising': owners(visit['cookies'], ADVERTISING),
        'analytics': owners(visit['cookies'], ANALYTICS),
        'measurement': owners(visit['cookies'], MEASUREMENT),
        'companies': {c for c in (company(r[0], r[1]) for r in visit['reqs']) if c},
        'ga_hit': bool(hits),
        'ga_hit_to_google': any(company(r[0], r[1]) == 'Google' for r in hits),
        'ga_denied': states == {'G100'},
        'ga_granted': bool(states & {'G101', 'G111'}),
        'banner_proven': visit.get('tcfStatus') == 'cmpuishown' and not visit.get('consents'),
    }


def main():
    listing, first, second = sys.argv[1:4]
    counted, not_opened, elsewhere, hosts = [], {}, {}, set()
    with open(listing) as f:
        rows = list(csv.reader(f))
    for country, _, domain in rows:
        a, b = read(first, domain), read(second, domain)
        if not a or not b:
            not_opened[country] = not_opened.get(country, 0) + 1
            continue
        # Two addresses that lead to the same place count once; so does one that sends us to another country's site.
        if a['host'] in hosts or a['host'].split('.')[-1] in set(COUNTRIES) - {country}:
            elsewhere[country] = elsewhere.get(country, 0) + 1
            continue
        hosts.add(a['host'])
        both = {k: a[k] & b[k] if isinstance(a[k], set) else a[k] and b[k] for k in a if k != 'host'}
        counted.append({'country': country, **both})

    out = csv.writer(sys.stdout, lineterminator='\n')
    header = None
    for country in (*COUNTRIES, 'all'):
        sites = [s for s in counted if country in (s['country'], 'all')]
        count = lambda test: sum(1 for s in sites if test(s))
        total = lambda d: sum(d.values()) if country == 'all' else d.get(country, 0)
        tracking = lambda s: bool(s['advertising'] or s['analytics'])
        row = {
            'country': country,
            'addresses': sum(1 for r in rows if country in (r[0], 'all')),
            'not_opened_twice': total(not_opened),
            'same_page_or_other_country': total(elsewhere),
            'sites_counted': len(sites),
            'tracking_cookie': count(tracking),
            'advertising_cookie': count(lambda s: s['advertising']),
            'measurement_cookie': count(lambda s: s['measurement']),
            'measurement_cookie_only': count(lambda s: s['measurement'] and not tracking(s)),
            'contacted_1_company': count(lambda s: s['companies']),
            'contacted_5_companies': count(lambda s: len(s['companies']) >= 5),
            'companies_median': statistics.median(len(s['companies']) for s in sites),
            'companies_max': max(len(s['companies']) for s in sites),
            'contacted_google': count(lambda s: 'Google' in s['companies']),
            'no_cookie_no_contact': count(lambda s: not tracking(s) and not s['companies']),
            'ga_hit': count(lambda s: s['ga_hit']),
            'ga_hit_to_google': count(lambda s: s['ga_hit_to_google']),
            'ga_hit_denied': count(lambda s: s['ga_denied']),
            'ga_hit_denied_with_ga_cookie': count(lambda s: s['ga_denied'] and 'Google Analytics' in s['analytics']),
            'ga_hit_granted': count(lambda s: s['ga_granted']),
            'ga_hit_granted_with_ga_cookie': count(lambda s: s['ga_granted'] and 'Google Analytics' in s['analytics']),
            'ga_hit_no_clear_state': count(lambda s: s['ga_hit'] and not s['ga_denied'] and not s['ga_granted']),
            'banner_proven': count(lambda s: s['banner_proven']),
            'banner_proven_tracking_cookie': count(lambda s: s['banner_proven'] and tracking(s)),
        }
        if header is None:
            header = list(row)
            out.writerow(header)
        out.writerow(row.values())


if __name__ == '__main__':
    assert company('stats.g.doubleclick.net', '/') == 'Google' and company('connect.facebook.net', '/it_IT/sdk.js') is None
    assert owners([['_ga_ABC1', '', 400], ['_gat', '', 1], ['_fbp', '', 0]], ADVERTISING | ANALYTICS) == {'Google Analytics'}
    main()
