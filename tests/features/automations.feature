@automations
Feature: The automations list
  A flow imported from a file the platform's "Export" writes, renamed and deleted from its row's menu, as a person
  does on the automations page.

  Background:
    Given I am signed in to the automations platform as "administrator"

  Scenario: A flow is listed, renamed and deleted
    Given the flow "Webship Echo List" is imported from "tests/fixtures/echo-flow.json" and published
    Then the automations list should show the flow "Webship Echo List"
    When I rename the flow "Webship Echo List" to "Webship Echo Renamed"
    Then the automations list should show the flow "Webship Echo Renamed"
    And the automations list should not show the flow "Webship Echo List"
    When I delete the flow "Webship Echo Renamed"
    Then the automations list should not show the flow "Webship Echo Renamed"
