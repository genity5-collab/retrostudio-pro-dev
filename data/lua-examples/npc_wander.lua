local npc = script.Parent
local humanoid = npc:FindFirstChildOfClass("Humanoid")
while true do
	local x = math.random(-20, 20)
	local z = math.random(-20, 20)
	humanoid:MoveTo(Vector3.new(x, 3, z))
	wait(2)
end
