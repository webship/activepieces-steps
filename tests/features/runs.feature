@runs
Feature: Runs and the run log
  A published flow called on its webhook runs once; the runs list shows the run, and its log shows what each step
  got and gave.

  Scenario: A call to a published flow is listed as a run that succeeded, with its log
    Given I am signed in to the automations platform as "administrator"
    And the flow "Webship Echo Runs" is imported from "tests/fixtures/echo-flow.json" and published
    When I call the webhook of the flow "Webship Echo Runs" with "value" "seven"
    Then the latest run of the flow "Webship Echo Runs" should be "Succeeded"
    When I open the latest run of the flow "Webship Echo Runs"
    Then the run log should say "Run Succeeded"
    And step 1 of the run log should show "value" "seven"
