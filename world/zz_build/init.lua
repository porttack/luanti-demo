-- Build machine only, not shipped: generate the survival and pvp middles, then report.
core.after(1, function()
	for _, c in ipairs({ { "survival", 4000 }, { "pvp", 8000 } }) do
		core.emerge_area({ x = c[2] - 96, y = -40, z = -96 }, { x = c[2] + 96, y = 120, z = 96 })
		-- The mod looks for a landing spot from high up, within 50 blocks of the middle.
		core.emerge_area({ x = c[2] - 56, y = 120, z = -56 }, { x = c[2] + 56, y = 335, z = 56 }, function(_, _, left)
			if left == 0 then core.log("action", "ZZ " .. c[1] .. " generated") end
		end)
	end
end)
local function report()
	local gates = { creative = { -23, 7 }, ocean = { -14, 19 }, survival = { 0, 24 }, pvp = { 14, 19 }, museum = { 23, 7 } }
	for key, g in pairs(gates) do
		core.load_area({ x = g[1], y = 204, z = g[2] })
		core.log("action", "ZZ gate " .. key .. " = " .. core.get_node({ x = g[1], y = 204, z = g[2] }).name)
	end
	core.log("action", "ZZ floor = " .. core.get_node({ x = 0, y = 200, z = -2 }).name)
end
core.register_on_joinplayer(function(p)
	local n = p:get_player_name()
	core.after(4, function()
		local q = core.get_player_by_name(n)
		if q then core.log("action", "ZZ join " .. core.pos_to_string(q:get_pos()) .. " yaw " .. q:get_look_horizontal() .. " time " .. core.get_timeofday()) end
		report()
	end)
end)
core.register_on_shutdown(report)
