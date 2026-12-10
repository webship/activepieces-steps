@connections
Feature: Connections
  A connection made on the connections page with a made-up key, renamed and deleted; and the refusal of one whose
  required field is empty.

  Background:
    Given I am signed in to the automations platform as "administrator"

  Scenario: A connection is made, renamed and deleted
    When I create a "Activepieces Platform" connection named "Webship Key" with the "API Key" "made-up-key-for-a-test"
    Then the connections page should show "Webship Key"
    When I rename the connection "Webship Key" to "Webship Key Renamed"
    Then the connections page should show "Webship Key Renamed"
    And the connections page should not show "Webship Key"
    When I delete the connection "Webship Key Renamed"
    Then the connections page should not show "Webship Key Renamed"

  Scenario: A connection without its key is not saved
    Then saving a "Activepieces Platform" connection named "Webship Empty Key" without its "API Key" should be refused
