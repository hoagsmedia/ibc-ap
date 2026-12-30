<script lang="ts">
	import KegForm from "../../KegForm.svelte";
	import type { PageProps } from "./$types";

	const { data }: PageProps = $props();
</script>

<KegForm title="Edit keg" form={data.form} />
