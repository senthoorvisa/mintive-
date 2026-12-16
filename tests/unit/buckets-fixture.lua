-- Offline Redis command fixture for the Lua adapter contract.
local state = {}
redis = {call = function(command, key, _, tokens, _, time)
  if command == "HMGET" then return state[key] or {false, false} end
  if command == "HSET" then state[key] = {tokens, time}; return 2 end
  assert(command == "PEXPIRE")
  return 1
end}
local take = assert(loadfile("src/lib/repositories/redis/token-buckets.lua"))
KEYS = {"tb:{desk}:a:monitor_only:*:*", "tb:{desk}:b:enforce:*:*"}
ARGV = {0, 1, 60000, "monitor_only", 2, 60000, "enforce"}
assert(take()[1] == 0)
local second = take()
assert(second[1] == 0 and second[2][1] == 1)
local blocked = take()
assert(blocked[1] == 30 and tonumber(state[KEYS[2]][1]) == 0)
ARGV[1] = 30000
assert(take()[1] == 0)
print("local bucket contract passed")
