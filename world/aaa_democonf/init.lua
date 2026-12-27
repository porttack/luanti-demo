-- The demo world's settings, set before the classroom mod reads them (this mod loads first).
for k, v in pairs({
	classroom_hub = "true", classroom_hub_y = "200", classroom_max_computer = "6",
	classroom_plot_width = "100", classroom_plot_length = "100", classroom_plot_columns = "6",
	classroom_default_z = "50", classroom_item_mode = "allowlist", classroom_allowed_items = "group:building_block",
	classroom_creative_y = "250", classroom_ocean_depth = "24", classroom_play_radius = "80",
	time_speed = "0", mobs_spawn = "false", mcl_game_music = "false", vl_cavesounds = "false",
	static_spawnpoint = "0,201,-2",
}) do core.settings:set(k, v) end

-- Time stands still in the demo, so keep it at midday.
core.after(0, function() core.set_timeofday(0.5) end)

-- Everyone starts on the hub, facing the five gates (yaw 0 is +z, where the arc stands).
core.register_on_joinplayer(function(player)
	local name = player:get_player_name()
	core.after(0.3, function()
		local p = core.get_player_by_name(name)
		if p then
			p:set_pos({ x = 0, y = 201, z = -2 })
			p:set_look_horizontal(0)
			p:set_look_vertical(0)
			core.set_timeofday(0.5)
		end
	end)
end)
