<template>
  <!-- Every page opens with this row: its title, what matters on it at a glance, then its actions
       on the right. A div, not <header>: the app's header rules target that element. -->
  <div class="ui-head">
    <h1>{{ title }}</h1>
    <slot />
    <span class="ui-spacer" />
    <slot name="actions" />
  </div>
</template>

<script setup>
defineProps({ title: { type: String, required: true } });
</script>
