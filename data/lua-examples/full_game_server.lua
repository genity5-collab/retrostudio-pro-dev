local Players = game:GetService("Players")

local folder = Instance.new("Folder")
folder.Name = "Coins"
folder.Parent = workspace
for i = 1, 12 do
	local coin = Instance.new("Part")
	coin.Name = "Coin" .. i
	coin.Shape = Enum.PartType.Cylinder
	coin.BrickColor = BrickColor.new("Bright yellow")
	coin.Position = Vector3.new(i * 6 - 36, 4, 0)
	coin.CFrame = CFrame.new(i * 6 - 36, 4, 0)
	coin.Anchored = true
	coin.Parent = folder
end
local function onTouch(hit)
	local who = Players:GetPlayerFromCharacter(hit.Parent)
	if who then
		local stats = who:FindFirstChild("leaderstats")
		if stats then
			stats.Coins.Value = stats.Coins.Value + 10
			print(who.Name, "picked a coin")
		end
		hit.Parent:FindFirstChild("Humanoid"):TakeDamage(2)
	end
end
for _, coin in pairs(folder:GetChildren()) do
	coin.Touched:Connect(onTouch)
end
while true do
	wait(5)
	local total = #folder:GetChildren()
	if total <= 0 then
		print("all coins taken")
	end
end
