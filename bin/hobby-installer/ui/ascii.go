package ui

import "github.com/charmbracelet/lipgloss"

const hoggiumBanner = `
 _   _  ___  ___  ___ ___ _   _ __  __
| | | |/ _ \|  _|/ _ \_ _| | | |  \/  |
| |_| | (_) | |_| (_) | || |_| | |\/| |
|  _  |\___/|  _|\___/___|\___/|_|  |_|
|_| |_|     |_|
`

var bannerStyle = lipgloss.NewStyle().
	Foreground(ColorPrimary).
	Bold(true)

func GetBanner() string {
	return bannerStyle.Render(hoggiumBanner)
}

func GetWelcomeArt() string {
	return lipgloss.JoinVertical(
		lipgloss.Center,
		GetBanner(),
		"",
		bannerStyle.Render("🦔 Self-Hosted Hobby Installer"),
	)
}

func GoodbyeView() string {
	return lipgloss.JoinVertical(
		lipgloss.Center,
		"",
		MutedStyle.Render("Goodbye! 🦔"),
		"",
	)
}
