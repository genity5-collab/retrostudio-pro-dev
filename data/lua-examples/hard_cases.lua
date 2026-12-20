local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local parts = {}
local folder = Instance.new("Folder")
folder.Name = "Coins"
folder.Parent = workspace
for i = 1, 10 do
	local part = Instance.new("Part")
	part.Name = "Coin" .. i
	part.CFrame = CFrame.new(i * 4, 5, 0)
	part.Parent = folder
	table.insert(parts, part)
end
local function award(player, amount)
	local stats = player.leaderstats
	if stats then
		stats.Coins.Value = stats.Coins.Value + amount
		print(player.Name, "now has", stats.Coins.Value)
	end
end
local function onTouch(hit)
	local player = Players:GetPlayerFromCharacter(hit.Parent)
	if player then
		award(player, 1)
		hit.Parent:FindFirstChild("Humanoid"):TakeDamage(5)
	end
end
for _, part in pairs(parts) do
	part.Touched:Connect(onTouch)
end
local count = #parts
print("coins", count)
local label = Instance.new("TextLabel")
label.Text = "Coins: " .. count
label.Parent = script.Parent
label.Size = UDim2.new(0, 200, 0, 50)
local function updateLabel()
	for i, v in ipairs(parts) do
		if v.Transparency == 0 then
			v.Transparency = 1
		else
			v.Transparency = 0
		end
	end
end
wait(1)
updateLabel()
RunService.Heartbeat:Connect(function()
	local t = tick()
	if t % 2 == 0 then
		print("beat")
	end
end)
local clone = label:Clone()
clone.Parent = script.Parent
clone.Text = string.upper("done")
local n = math.floor(3.7) + math.random(1, 5)
print(n)
local msg = "hello " .. tostring(n) .. "!"
print(msg)
repeat
	wait(0.5)
	count = count - 1
until count <= 0
print("finished")
