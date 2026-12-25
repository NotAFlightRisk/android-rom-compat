/** Answers for a phone whose only builds come without Google apps, linking the feed that shows it */
export const withoutGoogle = (source) => ({
  features: {
    push: {
      status: 'partial',
      inferred: true,
      note: 'Builds come without Google apps, add them yourself',
      source,
    },
    android_auto: {
      status: 'broken',
      inferred: true,
      note: "Builds come without Google apps, so Android Auto isn't there",
      source,
    },
    integrity: {
      status: 'fails',
      inferred: true,
      note: "Builds come without Google apps, so there's no Play Integrity check to pass",
      source,
    },
  },
});
