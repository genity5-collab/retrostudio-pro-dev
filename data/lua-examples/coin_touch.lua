local Players = game:GetService("Players")
local coin = Instance.new("Part")
coin.Name = "Coin"
coin.BrickColor = BrickColor.new("Bright yellow")
coin.Anchored = true
coin.Position = Vector3.new(0, 5, 0)
coin.Parent = workspace
local function giveCoins(player, amount)
	local stats = player:FindFirstChild("leaderstats")
	stats.Coins.Value = stats.Coins.Value + amount
end
coin.Touched:Connect(function(hit)
	local player = Players:GetPlayerFromCharacter(hit.Parent)
	if player then
		giveCoins(player, 5)
		print("coin collected")
	end
end)
