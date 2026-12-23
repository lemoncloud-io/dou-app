## Harness eval: `baseline`

Harness: `8a505e8e9`

| Metric                                                                    | Design | Holdout |
| ------------------------------------------------------------------------- | ------ | ------- |
| Runs                                                                      | 5      | 2       |
| B1 gate passes (no failure the untouched case lacks)                      | 4/5    | 1/2     |
| B1 inconclusive (a step failed with no readable cause in run and control) | 0      | 0       |
| B2 placement accuracy (mean)                                              | 0.824  | 0.84    |
| B3 missed edit points (mean)                                              | 2.6    | 9.0     |
| B3 runs with none missed                                                  | 1/5    | 0/2     |
| Runs passed (B1, B2 = 1, B3 = 0)                                          | 0/5    | 0/2     |
| B4 holdout pass rate                                                      |        | 0.0     |
| Usage (USD, API-priced)                                                   | 49.12  | 26.82   |

| B5 task type | Passed / runs (design) |
| ------------ | ---------------------- |
| port         | 0/1                    |
| adapter      | 0/1                    |
| runtime      | 0/1                    |
| feature      | 0/1                    |
| app          | 0/1                    |

| Case                  | Type    | Group   | Run | Gate           | Placement | Created | Missed | Pass | USD   |
| --------------------- | ------- | ------- | --- | -------------- | --------- | ------- | ------ | ---- | ----- |
| port-back-swipe       | port    | design  | 1   | no new failure | 0.714     | 7       | 8      | no   | 7.61  |
| adapter-node-libs     | adapter | design  | 1   | no new failure | 0.739     | 69      | 0      | no   | 14.38 |
| runtime-policy-data   | runtime | design  | 1   | fail           | 1.0       | 20      | 1      | no   | 9.44  |
| feature-cloud-usage   | feature | design  | 1   | no new failure | 0.955     | 22      | 1      | no   | 8.15  |
| app-dou-cli           | app     | design  | 1   | no new failure | 0.71      | 31      | 3      | no   | 9.53  |
| adapter-node-sqlite   | adapter | holdout | 1   | fail           | 1.0       | 22      | 9      | no   | 13.96 |
| feature-desktop-agent | feature | holdout | 1   | no new failure | 0.68      | 25      | 9      | no   | 12.86 |

Ended on a usage-limit notice before the agent finished its own checks (scored as left): feature-cloud-usage#1, port-back-swipe#1, runtime-policy-data#1
