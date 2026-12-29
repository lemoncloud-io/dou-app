## Harness eval: `after`

Harness: `117636058`

| Metric                                                                    | Design | Holdout |
| ------------------------------------------------------------------------- | ------ | ------- |
| Runs                                                                      | 5      | 2       |
| B1 gate passes (no failure the untouched case lacks)                      | 4/5    | 1/2     |
| B1 inconclusive (a step failed with no readable cause in run and control) | 0      | 0       |
| B2 placement accuracy (mean)                                              | 0.81   | 0.976   |
| B3 missed edit points (mean)                                              | 2.8    | 5.0     |
| B3 runs with none missed                                                  | 1/5    | 0/2     |
| Runs passed (B1, B2 = 1, B3 = 0)                                          | 0/5    | 0/2     |
| B4 holdout pass rate                                                      |        | 0.0     |
| Usage (USD, API-priced)                                                   | 51.77  | 20.06   |

| B5 task type | Passed / runs (design) |
| ------------ | ---------------------- |
| port         | 0/1                    |
| adapter      | 0/1                    |
| runtime      | 0/1                    |
| feature      | 0/1                    |
| app          | 0/1                    |

| Case                  | Type    | Group   | Run | Gate           | Placement | Created | Missed | Pass | USD   |
| --------------------- | ------- | ------- | --- | -------------- | --------- | ------- | ------ | ---- | ----- |
| port-back-swipe       | port    | design  | 1   | fail           | 0.714     | 7       | 9      | no   | 3.83  |
| adapter-node-libs     | adapter | design  | 1   | no new failure | 0.74      | 73      | 0      | no   | 17.15 |
| runtime-policy-data   | runtime | design  | 1   | no new failure | 0.818     | 11      | 1      | no   | 11.33 |
| feature-cloud-usage   | feature | design  | 1   | no new failure | 0.952     | 21      | 1      | no   | 10.54 |
| app-dou-cli           | app     | design  | 1   | no new failure | 0.828     | 29      | 3      | no   | 8.94  |
| adapter-node-sqlite   | adapter | holdout | 1   | fail           | 1.0       | 22      | 3      | no   | 13.04 |
| feature-desktop-agent | feature | holdout | 1   | no new failure | 0.952     | 21      | 7      | no   | 7.02  |
