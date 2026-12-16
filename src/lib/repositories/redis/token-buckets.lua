-- KEYS: unique, tenant-scoped bucket keys including limit, mode, caller and tool scope.
-- ARGV: millisecond timestamp followed by capacity, period_ms, mode per key.
-- Returns {retry_seconds, monitor_only_hit_indexes}. Check every bucket before committing.
local now = assert(tonumber(ARGV[1]))
local retry, observations, updates = 0, {}, {}
for i, key in ipairs(KEYS) do
  local at = 2 + (i - 1) * 3
  local capacity, period, mode = tonumber(ARGV[at]), tonumber(ARGV[at + 1]), ARGV[at + 2]
  assert(capacity and capacity == math.floor(capacity) and capacity >= 1 and capacity <= 1000000000)
  assert(period == 60000 or period == 3600000 or period == 86400000)
  assert(mode == "monitor_only" or mode == "enforce")
  local previous = redis.call("HMGET", key, "tokens", "time")
  local balance = tonumber(previous[1]) or capacity
  local last = tonumber(previous[2]) or now
  local available = math.min(capacity, balance + math.max(0, now - last) * 1.0 * capacity / period)
  if available < 1 then
    if mode == "enforce" then
      retry = math.max(retry, math.ceil((1 - available) * period / capacity / 1000))
    else
      table.insert(observations, i)
    end
  end
  updates[i] = {math.max(0, available - 1), period}
end
if retry == 0 then
  for i, key in ipairs(KEYS) do
    redis.call("HSET", key, "tokens", tostring(updates[i][1]), "time", tostring(now))
    redis.call("PEXPIRE", key, updates[i][2])
  end
end
return {retry, observations}
