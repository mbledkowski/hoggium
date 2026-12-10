import { LemonBanner, LemonButton } from "@posthog/lemon-ui";

import { urls } from "scenes/urls";

interface FeatureUnavailableProps {
	/** Name of the feature as the reader knows it, shown as the heading. */
	title: string;
	reason: string;
}

/** Scene-level state for a feature this installation cannot run, such as one whose backend is proprietary. */
export function FeatureUnavailable({
	title,
	reason,
}: FeatureUnavailableProps): JSX.Element {
	return (
		<div className="deprecated-space-y-4">
			<h1>{title}</h1>
			<LemonBanner type="warning">{reason}</LemonBanner>
			<div className="flex">
				<LemonButton type="primary" to={urls.default()}>
					Go back home
				</LemonButton>
			</div>
		</div>
	);
}
