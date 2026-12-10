@must-fail
Feature: Assertions that must fail on the demo platform
  Each scenario asserts something that is not true of the demo platform: its last step must fail with the message its
  description announces, and a hint. tests/check-must-fail.js runs them; what a scenario makes is removed at its end.

  Scenario: Still signed in
    Fails with: The browser is still signed in to the automations platform.
    Given I am signed in to the automations platform as "administrator"
    Then I should be signed out of the automations platform

  Scenario: A wrong refusal message
    Fails with: The sign-in form did not refuse with "Your account is locked"
    When I try to sign in to the automations platform as "member" with a wrong password
    Then the sign-in form should refuse it with "Your account is locked"

  Scenario: An account nobody made
    Fails with: There is no account "nobody" in worldParameters.users
    Given I am signed in to the automations platform as "nobody"

  Scenario: A step of the builder with no flow open
    Fails with: No flow is open in the builder.
    Given I am signed in to the automations platform as "administrator"
    When I test the step

  Scenario: A flow that is not there
    Fails with: The automations list does not show the flow "Webship Nowhere Flow".
    Given I am signed in to the automations platform as "administrator"
    Then the automations list should show the flow "Webship Nowhere Flow"

  Scenario: A flow that is still there
    Fails with: The automations list shows the flow "Webship Echo Must Fail".
    Given I am signed in to the automations platform as "administrator"
    And the flow "Webship Echo Must Fail" is imported from "tests/fixtures/echo-flow.json" and published
    Then the automations list should not show the flow "Webship Echo Must Fail"

  Scenario: A webhook answer the flow does not give
    Fails with: The flow's webhook did not answer "echo" "eight".
    Given I am signed in to the automations platform as "administrator"
    And the flow "Webship Echo Wrong Answer" is imported from "tests/fixtures/echo-flow.json" and published
    Then a call to the flow's webhook with "value" "seven" should answer "echo" "eight"

  Scenario: A connection that is not there
    Fails with: The connections page does not show "Webship Missing Key".
    Given I am signed in to the automations platform as "administrator"
    Then the connections page should show "Webship Missing Key"

  Scenario: The member listed as an administrator
    Fails with: The platform's users do not list "member@example.com" as "Admin".
    Given I am signed in to the automations platform as "administrator"
    Then the platform's users should list "member@example.com" as "Admin"

  Scenario: Platform Admin closed to its administrator
    Fails with: Platform Admin is open to this account.
    Given I am signed in to the automations platform as "administrator"
    Then the platform admin should be closed to me

  @unreachable
  Scenario: A platform that does not answer
    Fails with: The automations platform did not answer at http://127.0.0.1:9
    Given I am signed in to the automations platform as "administrator"
