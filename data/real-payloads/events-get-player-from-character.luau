-- [detranspile] unsupported block: ChildAdded
local type = child:IsA("Model")
if (type == "Model") then
    local humanoid = child:FindFirstChild("Humanoid")
    if (humanoid ~= nil) then
        local player = game.Players:GetPlayerFromCharacter("child")
        print(player)
    end
end

-- detranspile notes:
-- [GAP] statement block "ChildAdded" not reconstructed
