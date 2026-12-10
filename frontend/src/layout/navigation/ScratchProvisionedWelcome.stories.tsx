// Scratch story for a one-off visual check of the provisioned-welcome banner. Not for commit.
import type { Meta, StoryObj } from "@storybook/react";

import { ProvisionedWelcomeMessage } from "./projectNoticeLogic";

const meta = {
	title: "Scratch/Provisioned welcome",
	parameters: {
		layout: "padded",
		testOptions: { snapshotBrowsers: [] },
	},
	decorators: [
		(Story) => (
			<div className="LemonBanner LemonBanner--info max-w-[720px]">
				<div className="LemonBanner__content">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta;

export default meta;
type Story = StoryObj;

export const Default: Story = {
	render: () => <ProvisionedWelcomeMessage />,
};
