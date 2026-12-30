<script lang="ts">
	import QuestionForm from "../QuestionForm.svelte";
	import type { PageProps } from "./$types";

	const { form }: PageProps = $props();
</script>

<QuestionForm
	title="Add a test question"
	description="New questions go to the end of the test as soon as you save."
	message={form?.message}
/>
