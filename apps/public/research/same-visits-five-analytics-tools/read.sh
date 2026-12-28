#!/bin/sh
# usage: sh read.sh /r3   (or /r3/b for the robots)
# One block per tool. Columns: case, visitors, visits, page views, bounces, seconds.
# Each query repeats what that tool's own dashboard counts; GoatCounter has no
# bounce rate and no visit duration, so its last two columns are dashes.
P="$1"
BENCH="${BENCH:-bench}"
PRIVYTICS_DB="${PRIVYTICS_DB:-privytics-clickhouse}"
PRIVYTICS_PROJECT="${PRIVYTICS_PROJECT:-bench}"
FROM=$((${#P} + 2))

echo "[umami]"
docker exec "$BENCH-pg-1" psql -U postgres -d umami -At -F "$(printf '\t')" -c "
with visit as (
  select split_part(substr(url_path, $FROM), '/', 1) k, session_id, visit_id,
    count(*) filter (where event_type not in (2, 5)) views,
    bool_or(event_type = 2) has_event,
    extract(epoch from max(created_at) - min(created_at))::int seconds
  from website_event where url_path like '$P/%' and event_type <> 5 group by 1, 2, 3)
select k, count(distinct session_id), count(*), sum(views),
  count(*) filter (where views = 1 and not has_event), sum(seconds)
from visit where views > 0 group by 1 order by 1"

echo "[plausible]"
docker exec "$BENCH-ch-1" clickhouse-client -d plausible_events -q "
select splitByChar('/', substring(entry_page, $FROM))[1] k, uniqExact(user_id), uniqExact(session_id),
  sum(pageviews * sign), sum(is_bounce * sign), sum(duration * sign)
from sessions_v2 where entry_page like '$P/%' group by k order by k format TSV"

echo "[matomo]"
docker exec "${MATOMO_DB:-$BENCH-maria-1}" sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" matomo -N -e "$1"' sh "
select substring_index(substr(a.name, $FROM + char_length('shop.test')), '/', 1) k,
  count(distinct v.idvisitor), count(*), sum((
    select count(*) from matomo_log_link_visit_action l join matomo_log_action x on x.idaction = l.idaction_url
    where l.idvisit = v.idvisit and x.type = 1 and l.idaction_event_category is null)),
  sum(v.visit_total_actions <= 1), sum(v.visit_total_time)
from matomo_log_visit v join matomo_log_action a on a.idaction = v.visit_entry_idaction_url
where a.name like 'shop.test$P/%' group by 1 order by 1"

echo "[goatcounter]"
docker exec "$BENCH-goatcounter-1" goatcounter db query "
select substr(rest, 1, instr(rest || '/', '/') - 1) k, count(distinct session) visitors,
  count(distinct session) visits, sum(1 - event) views, '-' bounces, '-' seconds
from (select substr(p.path, $FROM) rest, hex(h.session) session, p.event event
  from hits h join paths p using (path_id) where p.path like '$P/%')
group by 1 order by 1" 2>&1
echo "[goatcounter, visits it set aside as robots: case, reason code, how many]"
docker exec "$BENCH-goatcounter-1" goatcounter db query "
select substr(path, $FROM) k, bot, count(*) n from bots where path like '$P/%' group by 1, 2 order by 1" 2>&1

echo "[privytics]"
docker exec "$PRIVYTICS_DB" clickhouse-client -d openpanel -q "
select splitByChar('/', substring(entry_path, $FROM))[1] k, uniqExact(device_id), count(),
  sum(screen_view_count), sum(is_bounce), round(sum(duration) / 1000)
from (select * from sessions final where project_id = '$PRIVYTICS_PROJECT' and entry_path like '$P/%')
group by k order by k format TSV"
