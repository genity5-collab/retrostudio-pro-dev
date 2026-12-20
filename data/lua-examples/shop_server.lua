game.Players.PlayerAdded:Connect(function(player)
  local stats = Instance.new("Folder")
  stats.Name = "leaderstats"
  stats.Parent = player
  local coins = Instance.new("IntValue")
  coins.Name = "Coins"
  coins.Parent = stats
  coins.Value = 100
end)
game.Players.PlayerRemoving:Connect(function(player)
  print(player.Name)
end)
