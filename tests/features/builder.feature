@builder
Feature: Building, testing and publishing a flow
  A flow made in the builder the way a person makes one: a webhook trigger tested with a call, a code step that
  doubles the value it gets, a step that answers the call, a test of the whole flow, and the published flow answering
  a live call. The flow is removed at the end.

  Scenario: A webhook flow doubles a value and answers the call
    Given I am signed in to the automations platform as "administrator"
    When I create a flow named "Webship Doubler"
    And I choose the "Catch Webhook" trigger of "Webhook"
    And I test the trigger with a call that has "value" "21"
    And I add the "Code" action of "Code" after step 1
    And I give the step the input "value" with "{{trigger['output']['queryParams']['value']}}"
    And I set the code of the step to:
      """
      export const code = async (inputs) => {
        return { doubled: Number(inputs.value) * 2 };
      };
      """
    And I test the step
    Then the step test should succeed with "doubled" "42"
    When I add the "Return Response" action of "Webhook" after step 2
    And I set the JSON body of the step to:
      """
      {"doubled": "{{step_1['output']['doubled']}}"}
      """
    And I test the whole flow
    Then the flow test should end with "Run Succeeded"
    When I publish the flow
    Then a call to the flow's webhook with "value" "50" should answer "doubled" "100"
