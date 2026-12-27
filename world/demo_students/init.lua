-- The demo's invented students. The dashboard pane beside the game decides where each one is
-- (its simulation is the only one). This mod acts it out: they wander, walk through a gate when
-- they change place, stop when paused, and wear their team's colour on their name, with their
-- team role and "look only" after it. Closing a world, the notes question and team names are
-- handed to the classroom mod, so the gates and the notebook behave as they do in class.
--
-- The page sends one JSON object per line down the engine's terminal pipe (standard input):
--   {"students":[{"n":"Sprocket","c":1,"on":true,"a":"hub","p":false,"t":0,"still":false,"flag":false,"role":"","look":false},...]}
--   {"cmd":"area_open","place":"ocean","open":false}   {"cmd":"team_name","team":1,"name":"..."}
--   {"cmd":"note_question","text":"..."}   {"cmd":"note_open"}
--   {"cmd":"hub","name":"Sprocket"}   {"cmd":"visit","name":"Sprocket","place":"plot"}
--   {"cmd":"say","text":"..."}       {"cmd":"report"} {"cmd":"gate","area":"ocean"}  (for the test)
-- Only the browser build has that pipe, and there a read never waits. On a desktop server it would,
-- so the page's launcher turns this mod's reading on with the setting demo_students_pipe. Mods may
-- not read standard input unless they are trusted, so the page also sets
-- secure.trusted_mods = demo_students. Never do that on a real server.

local pipe
if core.settings:get_bool("demo_students_pipe", false) then
	local env = core.request_insecure_environment()
	pipe = env and env.io.stdin
	if not pipe then core.log("error", "[demo] cannot listen to the page: not a trusted mod") end
end

local SPEED = 3.2
local NEAR = 110 -- a student is only drawn when a player is this close
local PLACES = {
	hub = { x = 0, z = 9, r = 9, top = 203, low = 199 }, -- between the start point and the gates, where a visitor looks first
	creative = { x = 0, z = 50, r = 14, top = 253, low = 248, plot = true },
	ocean = { x = 15000, z = 50, r = 14, top = 253, low = 248, plot = true },
	survival = { x = 4000, z = 0, r = 30, top = 118, low = -20 },
	pvp = { x = 8000, z = 0, r = 30, top = 118, low = -20 },
	museum = { x = 11950, z = 350, r = 9, top = 253, low = 248 },
}
local GATES = {
	creative = { x = -23, z = 7 }, ocean = { x = -14, z = 19 }, survival = { x = 0, z = 24 },
	pvp = { x = 14, z = 19 }, museum = { x = 23, z = 7 },
}
local ANIM = { stand = { x = 0, y = 79 }, walk = { x = 168, y = 187 } }
local LOOKS = { -- shirt, trousers, hair: a different set for each student
	{ top = 2, top_color = 0xffd9822b, bottom_color = 0xff3b4a6b, hair = 2, hair_color = 0xff5d3b1f },
	{ top = 4, top_color = 0xff4f9a4a, bottom_color = 0xff5a4632, hair = 4, hair_color = 0xff1f1a17 },
	{ top = 6, top_color = 0xffe0c04a, bottom_color = 0xff2f5d73, hair = 6, hair_color = 0xffc79a4b },
	{ top = 8, top_color = 0xff8a5bb5, bottom_color = 0xff33383d, hair = 8, hair_color = 0xff8a3b1f },
	{ top = 3, top_color = 0xffc9506b, bottom_color = 0xff4b5f3a, hair = 10, hair_color = 0xff3a2a22 },
}

local students = {} -- name -> { want = what the page last said, area =, pos =, ent = object, goal = }

local function say(text) core.log("action", "[demo] " .. text) end

local function centre(area, computer)
	local c = PLACES[area]
	if c.plot then
		-- the classroom mod knows where the plots are
		local x, z = classroom.plot_center({ computer = computer or 1, z = c.z }, c.x)
		return x, z, c
	end
	return c.x, c.z, c
end

local function near_centre(area, computer, r)
	local x, z, c = centre(area, computer)
	local a, d = math.random() * 2 * math.pi, math.sqrt(math.random()) * (r or c.r)
	return x + math.cos(a) * d, z + math.sin(a) * d
end

-- The height of the ground at x, z looking down from top. nil if it is not loaded or there is none.
local function ground(x, z, top, low)
	x, z = math.floor(x + 0.5), math.floor(z + 0.5)
	for y = math.floor(top + 0.5), low, -1 do
		local node = core.get_node_or_nil({ x = x, y = y, z = z })
		if not node then return nil end
		local def = core.registered_nodes[node.name]
		if def and def.walkable and core.get_item_group(node.name, "leaves") == 0 and core.get_item_group(node.name, "tree") == 0 then
			return y + 0.5
		end
	end
end

local function skin(i)
	local look = LOOKS[(i - 1) % #LOOKS + 1]
	if not (mcl_skins and mcl_skins.compile_skin and mcl_skins.template1) then return "character.png" end
	local s = table.copy(mcl_skins.template1)
	s.top, s.hair = mcl_skins.top[look.top] or s.top, mcl_skins.hair[look.hair] or s.hair
	s.top_color, s.bottom_color, s.hair_color = look.top_color, look.bottom_color, look.hair_color
	s.base_color = mcl_skins.base_color[(i - 1) % #mcl_skins.base_color + 1]
	return mcl_skins.compile_skin(s)
end

local function set_anim(self, name)
	if self.anim ~= name then
		self.anim = name
		self.object:set_animation(ANIM[name], 30)
	end
end

local function stop(self)
	self.object:set_velocity({ x = 0, y = 0, z = 0 })
	set_anim(self, "stand")
end

local function label(self, st)
	local w = st.want
	local team = classroom and classroom.TEAMS and classroom.TEAMS[w.t or 0]
	local text = st.name .. (type(w.role) == "string" and w.role ~= "" and (" (" .. w.role .. ")") or "")
		.. (w.flag and " (has a flag)" or "") .. (w.p and " (paused)" or "") .. (w.look and " (look only)" or "")
	local color = team and team.color or "#ffffff"
	if self.label ~= text .. color then
		self.label = text .. color
		self.object:set_properties({ nametag = text, nametag_color = color, nametag_bgcolor = "#00000080" })
	end
end

-- Move to another place at once. They are drawn there as soon as someone is near enough to see.
local function move_to(st, area)
	if st.ent then st.ent:remove(); st.ent = nil end
	st.area, st.pos, st.goal, st.gate = area, nil, nil, nil
end

core.register_entity("demo_students:student", {
	initial_properties = {
		visual = "mesh", mesh = "mcl_armor_character.b3d", textures = { "character.png", "blank.png", "blank.png" },
		visual_size = { x = 1, y = 1 }, collisionbox = { -0.3, 0, -0.3, 0.3, 1.8, 0.3 }, physical = false,
		pointable = true, static_save = false, makes_footstep_sound = false, infotext = "",
	},
	on_activate = function(self) self.object:set_armor_groups({ immortal = 1 }) end,
	on_punch = function() return true end,
	on_step = function(self, dtime)
		local st = students[self.who or ""]
		if not st or st.ent ~= self.object then self.object:remove() return end
		local w, pos = st.want, self.object:get_pos()
		st.pos = pos
		self.clock = (self.clock or 0) + dtime
		if self.clock < 0.1 then return end
		self.clock = 0
		label(self, st)
		if w.p or w.still then st.wait = 1 return stop(self) end

		-- On the hub and wanted somewhere else: walk to that gate and through it.
		if st.area == "hub" and w.a ~= "hub" and GATES[w.a] then
			if st.gate ~= w.a then st.gate, st.goal = w.a, table.copy(GATES[w.a]) end
			if math.hypot(st.goal.x - pos.x, st.goal.z - pos.z) < 0.8 then
				say(st.name .. " went through the " .. w.a .. " gate")
				return move_to(st, w.a)
			end
		elseif st.gate then
			st.gate, st.goal = nil, nil
		end
		if not st.goal then
			st.wait = (st.wait or 0) - 0.1
			if st.wait > 0 then return stop(self) end
			local x, z = near_centre(st.area, w.c)
			st.goal = { x = x, z = z }
		end
		local dx, dz = st.goal.x - pos.x, st.goal.z - pos.z
		local d = math.hypot(dx, dz)
		if d < 0.5 then
			st.goal, st.wait = nil, 1 + math.random() * 4
			return stop(self)
		end
		dx, dz = dx / d, dz / d
		local here = ground(pos.x, pos.z, pos.y + 0.6, math.floor(pos.y) - 4)
		local ahead = ground(pos.x + dx * 0.6, pos.z + dz * 0.6, pos.y + 1.6, math.floor(pos.y) - 4)
		if not here or not ahead or ahead - here > 1.1 or here - ahead > 3 then
			if st.gate then self.object:set_pos({ x = st.goal.x, y = pos.y, z = st.goal.z }) return end
			st.goal, st.wait = nil, 0.5 -- a wall, a drop or the edge of what is loaded: try another way
			return stop(self)
		end
		local y = math.max(here, ahead)
		if math.abs(y - pos.y) > 0.05 then self.object:set_pos({ x = pos.x, y = y, z = pos.z }) end
		self.object:set_velocity({ x = dx * SPEED, y = 0, z = dz * SPEED })
		self.object:set_yaw(core.dir_to_yaw({ x = dx, y = 0, z = dz }))
		set_anim(self, "walk")
	end,
})

-- Draw the ones a player is near enough to see.
local function draw()
	local player = core.get_connected_players()[1]
	if not player then return end
	local me = player:get_pos()
	for name, st in pairs(students) do
		if st.ent and not st.ent:get_pos() then st.ent = nil end
		if not st.want.on then
			if st.ent then st.ent:remove(); st.ent = nil end
			st.pos = nil
		else
			-- Nobody sees them leave from somewhere other than the hub, or from an empty hub.
			if st.area ~= st.want.a and (st.area ~= "hub" or not st.ent) then move_to(st, st.want.a) end
			if not st.ent then
				local cx, cz, c = centre(st.area, st.want.c)
				if math.hypot(me.x - cx, me.z - cz) < NEAR then
					local x, z = near_centre(st.area, st.want.c, st.area == "hub" and 8 or nil)
					local y = ground(x, z, c.top, c.low)
					if y then
						local obj = core.add_entity({ x = x, y = y, z = z }, "demo_students:student")
						if obj then
							local self = obj:get_luaentity()
							self.who = name
							st.ent, st.goal, st.gate = obj, nil, nil
							obj:set_properties({ textures = { skin(st.index), "blank.png", "blank.png" } })
							obj:set_yaw(math.random() * 6.28)
							label(self, st)
							stop(self)
						end
					end
				end
			end
		end
	end
end

local function visit(name, place)
	local st, player = students[name], core.get_connected_players()[1]
	if not st or not player then return end
	local area = place == "ocean" and "ocean" or "creative"
	if classroom and classroom.area_open and not classroom.area_open(area) then
		core.chat_send_player(player:get_player_name(), core.colorize("#ffdd55", "The " .. area .. " area is closed. Open it first."))
		return
	end
	local x, z, c = centre(place == "ocean" and "ocean" or "creative", st.want.c)
	player:set_pos({ x = x, y = 251, z = z - 6 })
	player:set_look_horizontal(0)
	say("teacher at the " .. (place == "ocean" and "ocean " or "") .. "plot of " .. name)
end

local function report()
	for name, st in pairs(students) do
		local p = st.ent and st.ent:get_pos()
		say(string.format("report %s area=%s want=%s on=%s paused=%s team=%d drawn=%s pos=%s", name, st.area, st.want.a,
			tostring(st.want.on), tostring(st.want.p), st.want.t or 0, tostring(p ~= nil), p and core.pos_to_string(p, 1) or "-"))
		local ent = st.ent and st.ent:get_properties()
		if ent then say("nametag " .. name .. " " .. ent.nametag) end
	end
	if classroom and classroom.places_status then
		local closed = {}
		for _, place in ipairs(classroom.places_status()) do
			if not place.open then closed[#closed + 1] = place.key end
		end
		say("classroom closed=" .. table.concat(closed, ",") .. " team1=" .. classroom.team_name(1)
			.. " question=" .. classroom.note_question())
	end
	local me = core.get_connected_players()[1]
	if me then say("report teacher pos=" .. core.pos_to_string(me:get_pos(), 1)) end
end

local count = 0
local function heard(line)
	local m = core.parse_json(line)
	if type(m) ~= "table" then return end
	if m.students then
		for _, w in ipairs(m.students) do
			if type(w.n) == "string" and PLACES[w.a or "hub"] then
				w.a = w.a or "hub"
				local st = students[w.n]
				if not st then
					count = count + 1
					st = { name = w.n, index = count, area = w.a }
					students[w.n] = st
				end
				st.want = w
			end
		end
	elseif m.cmd == "hub" and students[m.name] then move_to(students[m.name], "hub")
	elseif m.cmd == "visit" then visit(m.name, m.place)
	elseif m.cmd == "say" then core.chat_send_all(core.colorize("#ffdd55", "Teacher: " .. tostring(m.text)))
	elseif m.cmd == "report" then report()
	elseif m.cmd == "area_open" and classroom and PLACES[m.place] and m.place ~= "hub" and type(m.open) == "boolean" then
		classroom.set_area_open(m.place, m.open)
		core.chat_send_all(core.colorize("#ffdd55", "The " .. m.place .. " area is " .. (m.open and "open" or "closed") .. "."))
	elseif m.cmd == "team_name" and classroom and classroom.TEAMS[m.team] and type(m.name) == "string" then
		classroom.set_team_name(m.team, m.name)
	elseif m.cmd == "note_question" and classroom and type(m.text) == "string" then
		classroom.set_note_question(m.text)
	elseif m.cmd == "note_open" and classroom then
		-- In class this opens on the students' screens. Here it opens on yours, so you see theirs.
		local me = core.get_connected_players()[1]
		if me then classroom.open_notes(me:get_player_name()) end
	elseif m.cmd == "gate" and PLACES[m.area] then -- what stepping into a gate does, for the test
		local me = core.get_connected_players()[1]
		if me and classroom and classroom.send_to_area then classroom.send_to_area(me, m.area, true) end
	end
end

if pipe then
	local clock = 0
	core.register_globalstep(function(dtime)
		for _ = 1, 10 do
			local line = pipe:read("*l")
			if not line then break end
			heard(line)
		end
		clock = clock + dtime
		if clock > 0.5 then clock = 0; draw() end
	end)
	say("students: listening to the page")
end
