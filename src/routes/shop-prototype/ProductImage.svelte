<script lang="ts">
	/**
	 * One consistent frame for every product. Uses the photo when there is one, and falls back to a
	 * drawing with the club logo when it is missing or fails to load.
	 */
	let {
		name,
		category,
		image,
		decorative = false,
		dimmed = false,
		class: className = ""
	}: {
		name: string;
		category: string;
		image: string;
		decorative?: boolean;
		dimmed?: boolean;
		class?: string;
	} = $props();

	let failedUrl = $state("");
	let photo = $derived(image && image !== failedUrl ? image : "");
	let kind = $derived(
		/hood|sweat/i.test(name)
			? "hoodie"
			: /\b(cap|hat|visor|beanie)s?\b/i.test(name)
				? "cap"
				: /\b(tote|bag)s?\b/i.test(name)
					? "tote"
					: /glass|\b(pint|mug|stein)s?\b/i.test(name)
						? "glass"
						: category === "Apparel"
							? "tee"
							: "crest"
	);

	/** The browser can give up on a photo before Svelte attaches onerror, so check once on mount. */
	function checkLoaded(node: HTMLImageElement) {
		if (node.complete && node.naturalWidth === 0) failedUrl = node.getAttribute("src") ?? "";
	}
</script>

{#snippet logo(x: number, y: number, width: number)}
	<image href="/logo-ibc.webp" {x} {y} {width} height={(width * 186) / 340} />
{/snippet}

<div class="frame bg-secondary relative overflow-hidden {className}">
	{#if photo}
		<img
			src={photo}
			alt={decorative ? "" : name}
			class="size-full object-cover {dimmed ? 'opacity-55 grayscale' : ''}"
			onerror={() => (failedUrl = photo)}
			use:checkLoaded
		/>
	{:else}
		<svg
			viewBox="0 0 400 400"
			class="size-full {dimmed ? 'opacity-55 grayscale' : ''}"
			role={decorative ? undefined : "img"}
			aria-label={decorative ? undefined : name + ", illustration"}
			aria-hidden={decorative ? true : undefined}
		>
			<ellipse class="sun" cx="200" cy="206" rx="178" ry="128" />
			<g stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
				{#if kind === "tee"}
					<path
						class="light"
						d="M148 84 106 100 44 166 90 212 114 190V326Q200 338 286 326V190L310 212 356 166 294 100 252 84Q200 128 148 84Z"
					/>
					<path class="line" d="M134 90Q200 150 266 90M114 190 118 152M286 190 282 152" />
					{@render logo(138, 160, 124)}
				{:else if kind === "hoodie"}
					<path
						class="dark"
						d="M142 108 98 126Q80 136 74 162L44 304 86 316 112 214V332Q200 344 288 332V214L314 316 356 304 326 162Q320 136 302 126L258 108Z"
					/>
					<path
						class="dark"
						d="M140 116C122 62 160 40 200 40S278 62 260 116C240 146 160 146 140 116Z"
					/>
					<path
						class="shade"
						d="M160 108C150 76 176 60 200 60S250 76 240 108C226 126 174 126 160 108Z"
					/>
					<path
						class="seam"
						d="M182 128V164M218 128V160M148 268H252L274 318H126ZM112 214 116 172M288 214 284 172"
					/>
					{@render logo(136, 180, 128)}
				{:else if kind === "cap"}
					<path class="dark" d="M92 244C88 152 140 108 200 108S312 152 308 244Z" />
					<path
						class="seam"
						d="M200 108V130M146 126C122 152 112 196 112 236M254 126C278 152 288 196 288 236"
					/>
					<path
						class="shade"
						d="M88 240C130 216 270 216 312 240 346 276 306 300 200 300S54 276 88 240Z"
					/>
					<path class="dark" d="M186 108Q200 96 214 108Z" />
					{@render logo(134, 144, 132)}
				{:else if kind === "tote"}
					<path class="line" d="M150 156V108Q150 62 200 62T250 108V156" />
					<path class="light" d="M98 150H302L314 336Q200 346 86 336Z" />
					<path class="line" d="M97 168H303" />
					{@render logo(126, 204, 148)}
				{:else if kind === "glass"}
					<path class="light" d="M116 74H284L264 334Q200 344 136 334Z" />
					<path class="beer" d="M124 130H276L261 324Q200 332 139 324Z" />
					<path
						class="foam"
						d="M118 98Q138 82 158 96T200 94 242 96 282 98L279 134Q200 146 121 134Z"
					/>
					{@render logo(136, 184, 128)}
				{:else}
					{@render logo(60, 124, 280)}
				{/if}
			</g>
		</svg>
	{/if}
</div>

<style>
	/* Colors sampled from the club logo: cream sail, wordmark green, lager. */
	.sun {
		fill: color-mix(in oklch, var(--lager) 80%, var(--secondary));
	}
	.light {
		fill: #fdfaf0;
		stroke: #4b5b52;
	}
	.dark {
		fill: #4b5b52;
		stroke: #33403a;
	}
	.shade {
		fill: #3c4a42;
		stroke: #33403a;
	}
	.beer {
		fill: #dfa437;
	}
	.foam {
		fill: #fffdf6;
		stroke: #4b5b52;
	}
	.line {
		fill: none;
		stroke: #4b5b52;
	}
	.seam {
		fill: none;
		stroke: #ded39c;
		stroke-width: 2.5;
	}
	:global(.dark) .sun {
		fill: color-mix(in oklch, var(--lager) 62%, var(--secondary));
	}
</style>
