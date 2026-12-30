<script lang="ts">
	import QuestionForm from "../../QuestionForm.svelte";
	import type { PageProps } from "./$types";

	const { data, form }: PageProps = $props();
</script>

{#key data.question.id}
	<QuestionForm
		title="Edit test question"
		description="Changes apply to the test as soon as you save. People who already passed aren’t affected."
		question={data.question}
		message={form?.message}
	/>
{/key}
