local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local player = Players.LocalPlayer
local coins = player:WaitForChild("leaderstats"):WaitForChild("Coins")
local gui = Instance.new("ScreenGui")
gui.Parent = player.PlayerGui
local hud = Instance.new("TextLabel")
hud.Name = "CoinHud"
hud.Size = UDim2.new(0, 220, 0, 44)
hud.Position = UDim2.new(0, 12, 1, -56)
hud.BackgroundColor3 = Color3.fromRGB(18, 18, 26)
hud.TextColor3 = Color3.fromRGB(255, 236, 120)
hud.Text = "Coins: 0"
hud.Parent = gui
local function refresh()
	hud.Text = "Coins: " .. tostring(coins.Value)
	if coins.Value >= 100 then
		hud.TextColor3 = Color3.fromRGB(120, 255, 140)
	else
		hud.TextColor3 = Color3.fromRGB(255, 236, 120)
	end
end
refresh()
coins:GetPropertyChangedSignal("Value"):Connect(refresh)
