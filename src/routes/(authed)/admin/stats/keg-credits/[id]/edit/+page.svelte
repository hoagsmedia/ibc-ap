<script lang="ts">
	import KegCreditForm from "../../KegCreditForm.svelte";
	import type { PageProps } from "./$types";

	const { data }: PageProps = $props();
</script>

<KegCreditForm title="Edit keg credits" form={data.form} />
