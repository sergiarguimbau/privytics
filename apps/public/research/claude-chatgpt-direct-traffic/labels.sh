# How each tool stored the visits of one run of ai-visits.cjs:  bash labels.sh run1
# Container names are those of the test bench. Set PRIVYTICS_CH and PROJECT for your own install.
R="$1"
PRIVYTICS_CH="${PRIVYTICS_CH:-privytics-ch-1}"; PROJECT="${PROJECT:-blog-lab}"

# Umami computes the channel when it draws the report. This is the part of getChannelMetrics.ts
# (v3.5.1) that applies to visits without a paid click ID, shortened to the domains used here.
# Its list of social sites has t.co, matched anywhere in the address, so copilot.com is caught too.
echo "# umami: visit | referrer | utm_source | channel"
docker exec privylab-pg-1 psql -U postgres -d umami -F ' | ' -Atc "
select url_path, referrer_domain, utm_source, coalesce(nullif(case
  when referrer_domain = '' and url_query = '' then 'direct'
  when utm_medium ilike any (array['%referral%','%app%','%link%']) then 'referral'
  when referrer_domain ilike any (array['%chatgpt.com%','%claude.ai%','%copilot.microsoft.com%','%gemini.google.com%','%meta.ai%','%perplexity.ai%']) then 'llm'
  when referrer_domain ilike '%google.%' then 'organicSearch'
  when referrer_domain ilike '%t.co%' then 'organicSocial'
  when referrer_domain <> regexp_replace(hostname, '^www.', '') and referrer_domain <> '' then 'referral'
  else '' end, ''), 'direct')
from website_event where url_path like '/$R/ai/%' order by 1"

echo "# plausible: visit, source, referrer, channel"
docker exec privylab-ch-1 clickhouse-client -d plausible_events -q "
select entry_page, referrer_source, referrer, acquisition_channel
from sessions_v2 where entry_page like '/$R/ai/%' and sign = 1 order by 1 format TSV"

echo "# matomo: visit, type (1 direct, 2 search, 3 website, 6 campaign, 8 AI assistant), name"
docker exec privylab-maria-1 mariadb -uroot -p"${MATOMO_DB_PASSWORD}" matomo -N -e "
select a.name, v.referer_type, v.referer_name from matomo_log_visit v
join matomo_log_action a on a.idaction = v.visit_entry_idaction_url
where a.name like 'shop.test/$R/ai/%' order by 1"

echo "# privytics: visit, referrer, name, type"
docker exec "$PRIVYTICS_CH" clickhouse-client -d openpanel -q "
select path, any(referrer), any(referrer_name), any(referrer_type)
from events where project_id = '$PROJECT' and path like '/$R/ai/%' and name = 'screen_view'
group by 1 order by 1 format TSV"
