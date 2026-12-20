local player = game.Players.LocalPlayer
local gui = Instance.new("ScreenGui")
gui.Name = "Shop"
gui.Parent = player.PlayerGui
local frame = Instance.new("Frame")
frame.Size = UDim2.new(0, 300, 0, 200)
frame.Parent = gui
local buy = Instance.new("TextButton")
buy.Text = "Buy 50"
buy.Size = UDim2.new(1, 0, 0, 50)
buy.Parent = frame
buy.MouseButton1Click:Connect(function()
  print("asking the server to buy")
end)
