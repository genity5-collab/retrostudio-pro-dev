local label = script.Parent
local timeLeft = 30
while timeLeft > 0 do
	label.Text = tostring(timeLeft)
	timeLeft = timeLeft - 1
	wait(1)
end
label.Text = "Go"
